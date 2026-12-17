// Metadata cleaning for uploaded media. The server never trusts the client to
// strip EXIF/GPS, ID3/Vorbis comments or container user-data: every upload runs
// through this module before storage. Unknown or malformed payloads are passed
// through unchanged so file sharing does not break for formats we cannot parse.
import { Readable } from "node:stream";
import { FileTooLarge } from "../chat/storage.js";

const cleanMime = (mime) =>
  String(mime ?? "").split(";")[0].trim().toLowerCase();

const extensionOf = (name) => {
  const match = /\.([a-z0-9]+)$/i.exec(String(name ?? "").trim());
  return match ? match[1].toLowerCase() : "";
};

const concat = (parts) => Buffer.concat(parts);

// ---------------------------------------------------------------------------
// Images
// ---------------------------------------------------------------------------

function stripJpeg(buffer) {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) return buffer;
  const parts = [buffer.subarray(0, 2)];
  let i = 2;
  while (i < buffer.length) {
    if (buffer[i] !== 0xff) return buffer;
    let j = i + 1;
    while (j < buffer.length && buffer[j] === 0xff) j += 1;
    if (j >= buffer.length) return buffer;
    const marker = buffer[j];
    if (marker === 0xd9) {
      parts.push(buffer.subarray(i, j + 1));
      return concat(parts);
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      parts.push(buffer.subarray(i, j + 1));
      i = j + 1;
      continue;
    }
    if (j + 2 >= buffer.length) return buffer;
    const length = buffer.readUInt16BE(j + 1);
    if (length < 2 || j + 1 + length > buffer.length) return buffer;
    const segmentEnd = j + 1 + length;
    if (marker === 0xda) {
      parts.push(buffer.subarray(i, segmentEnd));
      const eoi = buffer.indexOf(Buffer.from([0xff, 0xd9]), segmentEnd);
      if (eoi < 0) return buffer;
      parts.push(buffer.subarray(segmentEnd, eoi + 2));
      // Anything after EOI is trailing payload/metadata.
      return concat(parts);
    }
    let keep = true;
    if (marker === 0xfe) keep = false; // COM
    else if (marker >= 0xe0 && marker <= 0xef) {
      const payload = buffer.subarray(j + 3, segmentEnd);
      if (marker === 0xe0)
        keep = payload.subarray(0, 5).toString("latin1") === "JFIF\0";
      else if (marker === 0xe2)
        keep = payload.subarray(0, 12).toString("latin1") === "ICC_PROFILE\0";
      else if (marker === 0xee)
        keep = payload.subarray(0, 5).toString("latin1") === "Adobe";
      else keep = false;
    }
    if (keep) parts.push(buffer.subarray(i, segmentEnd));
    i = segmentEnd;
  }
  return buffer;
}

const PNG_METADATA_CHUNKS = new Set([
  "tEXt",
  "zTXt",
  "iTXt",
  "eXIf",
  "tIME",
  "pHYs",
  "iCCP",
  "sPLT",
  "hIST",
  "oFFs",
  "pCAL",
  "sCAL",
  "sTER",
]);

function stripPng(buffer) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buffer.length < 8 || !buffer.subarray(0, 8).equals(signature)) return buffer;
  const parts = [buffer.subarray(0, 8)];
  let i = 8;
  let sawEnd = false;
  while (i + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(i);
    const type = buffer.toString("latin1", i + 4, i + 8);
    const end = i + 12 + length;
    if (end > buffer.length) return buffer;
    const critical = type.charCodeAt(0) >= 65 && type.charCodeAt(0) <= 90;
    if (critical || !PNG_METADATA_CHUNKS.has(type)) parts.push(buffer.subarray(i, end));
    i = end;
    if (type === "IEND") {
      sawEnd = true;
      break;
    }
  }
  if (!sawEnd) return buffer;
  return concat(parts);
}

function skipGifSubBlocks(buffer, start) {
  let i = start;
  while (i < buffer.length) {
    const size = buffer[i];
    i += 1;
    if (size === 0) return i;
    if (i + size > buffer.length) return -1;
    i += size;
  }
  return -1;
}

function stripGif(buffer) {
  if (buffer.length < 13 || buffer.toString("latin1", 0, 6) !== "GIF87a" && buffer.toString("latin1", 0, 6) !== "GIF89a") return buffer;
  const parts = [];
  const flags = buffer[10];
  const colorTableSize = flags & 0x80 ? 3 * (1 << ((flags & 0x07) + 1)) : 0;
  const headerEnd = 13 + colorTableSize;
  if (headerEnd > buffer.length) return buffer;
  parts.push(buffer.subarray(0, headerEnd));
  let i = headerEnd;
  while (i < buffer.length) {
    const introducer = buffer[i];
    if (introducer === 0x3b) {
      parts.push(buffer.subarray(i, i + 1));
      return concat(parts);
    }
    if (introducer === 0x2c) {
      if (i + 10 > buffer.length) return buffer;
      const localFlags = buffer[i + 9];
      const localTable = localFlags & 0x80 ? 3 * (1 << ((localFlags & 0x07) + 1)) : 0;
      const dataStart = i + 10 + localTable;
      const dataEnd = skipGifSubBlocks(buffer, dataStart);
      if (dataEnd < 0) return buffer;
      parts.push(buffer.subarray(i, dataEnd));
      i = dataEnd;
      continue;
    }
    if (introducer === 0x21) {
      if (i + 2 > buffer.length) return buffer;
      const label = buffer[i + 1];
      const blockEnd = skipGifSubBlocks(buffer, i + 2);
      if (blockEnd < 0) return buffer;
      let keep = false;
      if (label === 0xf9) keep = true; // graphic control
      else if (label === 0xff) {
        const identifierEnd = i + 2 + 1 + Math.min(buffer[i + 2], 11);
        const identifier = buffer
          .subarray(i + 3, identifierEnd)
          .toString("latin1");
        keep = identifier === "NETSCAPE2.0" || identifier === "ANIMEXTS1.0";
      }
      if (keep) parts.push(buffer.subarray(i, blockEnd));
      i = blockEnd;
      continue;
    }
    return buffer;
  }
  return buffer;
}

function stripWebp(buffer) {
  if (
    buffer.length < 12 ||
    buffer.toString("latin1", 0, 4) !== "RIFF" ||
    buffer.toString("latin1", 8, 12) !== "WEBP"
  )
    return buffer;
  const parts = [buffer.subarray(0, 12)];
  const metadata = new Set(["EXIF", "XMP ", "ICCP"]);
  let i = 12;
  while (i + 8 <= buffer.length) {
    const type = buffer.toString("latin1", i, i + 4);
    const size = buffer.readUInt32LE(i + 4);
    const end = i + 8 + size;
    const padded = end + (size & 1);
    if (padded > buffer.length) return buffer;
    if (type === "VP8X") {
      const chunk = Buffer.from(buffer.subarray(i, padded));
      if (chunk.length > 8) chunk[8] &= ~(0x20 | 0x08 | 0x04);
      parts.push(chunk);
    } else if (!metadata.has(type)) {
      parts.push(buffer.subarray(i, padded));
    }
    i = padded;
  }
  if (i !== buffer.length) return buffer;
  const output = concat(parts);
  output.writeUInt32LE(output.length - 8, 4);
  return output;
}

function stripBmp(buffer) {
  if (buffer.length < 14 || buffer.toString("latin1", 0, 2) !== "BM") return buffer;
  const declared = buffer.readUInt32LE(2);
  if (declared >= 14 && declared < buffer.length) return buffer.subarray(0, declared);
  return buffer;
}

// ---------------------------------------------------------------------------
// Audio
// ---------------------------------------------------------------------------

function syncSafeSize(buffer, offset) {
  return (
    ((buffer[offset] & 0x7f) << 21) |
    ((buffer[offset + 1] & 0x7f) << 14) |
    ((buffer[offset + 2] & 0x7f) << 7) |
    (buffer[offset + 3] & 0x7f)
  );
}

function stripMp3(buffer) {
  let start = 0;
  let changed = false;
  // ID3v2 tags at the beginning (may be repeated).
  while (
    start + 10 <= buffer.length &&
    buffer.toString("latin1", start, start + 3) === "ID3"
  ) {
    const size = syncSafeSize(buffer, start + 6);
    const total = 10 + size + (buffer[start + 5] & 0x10 ? 10 : 0);
    if (total < 10 || start + total > buffer.length) return buffer;
    start += total;
    changed = true;
  }
  let end = buffer.length;
  // Trim trailing tags: ID3v1, APEv2 and Lyrics3. Loop because they can stack.
  for (let guard = 0; guard < 4; guard += 1) {
    if (end - start >= 128 && buffer.toString("latin1", end - 128, end - 125) === "TAG") {
      end -= 128;
      changed = true;
      continue;
    }
    if (end - start >= 32 && buffer.toString("latin1", end - 32, end - 24) === "APETAGEX") {
      const footerSize = buffer.readUInt32LE(end - 32 + 12);
      if (footerSize < 32 || footerSize > end - start) break;
      let tagStart = end - footerSize;
      if (
        tagStart - 32 >= start &&
        buffer.toString("latin1", tagStart - 32, tagStart - 24) === "APETAGEX"
      )
        tagStart -= 32;
      end = tagStart;
      changed = true;
      continue;
    }
    if (end - start >= 15 && buffer.toString("latin1", end - 9, end) === "LYRICS200") {
      const lyricsSize = Number.parseInt(
        buffer.toString("latin1", end - 15, end - 9),
        10,
      );
      if (Number.isFinite(lyricsSize) && lyricsSize + 15 <= end - start) {
        end -= lyricsSize + 15;
        changed = true;
        continue;
      }
    }
    break;
  }
  if (!changed) return buffer;
  return Buffer.from(buffer.subarray(start, end));
}

function stripFlac(buffer) {
  if (buffer.length < 8 || buffer.toString("latin1", 0, 4) !== "fLaC") return buffer;
  const parts = [buffer.subarray(0, 4)];
  let i = 4;
  let sawStreamInfo = false;
  let done = false;
  while (i + 4 <= buffer.length) {
    const header = buffer[i];
    const last = Boolean(header & 0x80);
    const type = header & 0x7f;
    const length = (buffer[i + 1] << 16) | (buffer[i + 2] << 8) | buffer[i + 3];
    const dataStart = i + 4;
    const end = dataStart + length;
    if (end > buffer.length) return buffer;
    if (type === 0 && !sawStreamInfo) {
      sawStreamInfo = true;
      // Keep STREAMINFO as the only metadata block, marked as the last one.
      const blockHeader = Buffer.from([0x80, buffer[i + 1], buffer[i + 2], buffer[i + 3]]);
      parts.push(blockHeader, buffer.subarray(dataStart, end));
    }
    i = end;
    if (last) {
      done = true;
      break;
    }
  }
  if (!sawStreamInfo || !done) return buffer;
  if (i < buffer.length) parts.push(buffer.subarray(i));
  return concat(parts);
}

function stripRiff(buffer, kind) {
  if (
    buffer.length < 12 ||
    buffer.toString("latin1", 0, 4) !== "RIFF" ||
    buffer.toString("latin1", 8, 12) !== kind
  )
    return buffer;
  const drop =
    kind === "WAVE"
      ? new Set([
          "LIST",
          "id3 ",
          "ID3 ",
          "bext",
          "iXML",
          "axml",
          "XMP ",
          "_PMX",
          "JUNK",
          "PAD ",
          "cue ",
          "smpl",
        ])
      : new Set(["id3 ", "ID3 ", "XMP ", "JUNK", "PAD ", "IDIT"]);
  const parts = [buffer.subarray(0, 12)];
  let i = 12;
  while (i + 8 <= buffer.length) {
    const id = buffer.toString("latin1", i, i + 4);
    const size = buffer.readUInt32LE(i + 4);
    const end = i + 8 + size;
    const padded = end + (size & 1);
    if (padded > buffer.length) return buffer;
    if (!drop.has(id)) parts.push(buffer.subarray(i, padded));
    i = padded;
  }
  if (i !== buffer.length) return buffer;
  const output = concat(parts);
  output.writeUInt32LE(output.length - 8, 4);
  return output;
}

function stripWav(buffer) {
  return stripRiff(buffer, "WAVE");
}

function stripAvi(buffer) {
  return stripRiff(buffer, "AVI ");
}

// Ogg CRC (non-reflected polynomial 0x04c11db7).
const OGG_CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let r = i << 24;
    for (let bit = 0; bit < 8; bit += 1)
      r = r & 0x80000000 ? ((r << 1) ^ 0x04c11db7) >>> 0 : (r << 1) >>> 0;
    table[i] = r >>> 0;
  }
  return table;
})();

function oggCrc(buffer) {
  let crc = 0;
  for (const byte of buffer)
    crc = ((crc << 8) ^ OGG_CRC_TABLE[((crc >>> 24) ^ byte) & 0xff]) >>> 0;
  return crc >>> 0;
}

function parseOggPages(buffer) {
  const pages = [];
  let i = 0;
  while (i < buffer.length) {
    if (
      i + 27 > buffer.length ||
      buffer.toString("latin1", i, i + 4) !== "OggS" ||
      buffer[i + 4] !== 0
    )
      return null;
    const segments = buffer[i + 26];
    const tableStart = i + 27;
    const payloadStart = tableStart + segments;
    if (payloadStart > buffer.length) return null;
    let payloadLength = 0;
    for (let s = 0; s < segments; s += 1) payloadLength += buffer[tableStart + s];
    const pageEnd = payloadStart + payloadLength;
    if (pageEnd > buffer.length) return null;
    pages.push({
      headerType: buffer[i + 5],
      granule: Buffer.from(buffer.subarray(i + 6, i + 14)),
      serial: buffer.readUInt32LE(i + 14),
      sequence: buffer.readUInt32LE(i + 18),
      segmentTable: buffer.subarray(tableStart, payloadStart),
      payload: buffer.subarray(payloadStart, pageEnd),
      raw: buffer.subarray(i, pageEnd),
    });
    i = pageEnd;
  }
  return pages;
}

function packetsFromOggPages(pages, maxPackets) {
  const packets = [];
  let current = [];
  let consumedPages = 0;
  outer: for (let p = 0; p < pages.length; p += 1) {
    const page = pages[p];
    let offset = 0;
    for (let s = 0; s < page.segmentTable.length; s += 1) {
      const length = page.segmentTable[s];
      current.push(page.payload.subarray(offset, offset + length));
      offset += length;
      if (length < 255) {
        packets.push(concat(current));
        current = [];
        if (packets.length >= maxPackets) {
          // Only accept header pages that end exactly with the header packet.
          if (offset !== page.payload.length) return null;
          consumedPages = p + 1;
          break outer;
        }
      }
    }
    if (!packets.length && p > 20) return null;
  }
  if (packets.length < maxPackets || consumedPages === 0) return null;
  return { packets, consumedPages };
}

function oggPacketSegments(packet) {
  const segments = [];
  let remaining = packet.length;
  while (remaining >= 255) {
    segments.push(255);
    remaining -= 255;
  }
  segments.push(remaining);
  return segments;
}

function buildOggPages(packets, serial, startSequence = 0) {
  const pages = [];
  let sequence = startSequence;
  let bos = true;
  // Header packets stay on separate pages (the Ogg Vorbis/Opus mappings expect
  // identification and comment headers in their own pages).
  for (const packet of packets) {
    const segmentTable = oggPacketSegments(packet);
    if (segmentTable.length > 255) return null;
    const header = Buffer.alloc(27);
    header.write("OggS", 0, "latin1");
    header[4] = 0;
    header[5] = bos ? 0x02 : 0x00;
    header.fill(0, 6, 14); // header packets carry granule position 0
    header.writeUInt32LE(serial, 14);
    header.writeUInt32LE(sequence, 18);
    header.writeUInt32LE(0, 22);
    header[26] = segmentTable.length;
    const page = Buffer.concat([header, Buffer.from(segmentTable), packet]);
    page.writeUInt32LE(oggCrc(page), 22);
    pages.push(page);
    sequence += 1;
    bos = false;
  }
  return pages;
}

function rewriteOggPageSequence(raw, sequence) {
  const page = Buffer.from(raw);
  page.writeUInt32LE(sequence, 18);
  page.writeUInt32LE(0, 22);
  page.writeUInt32LE(oggCrc(page), 22);
  return page;
}

function stripOgg(buffer) {
  if (buffer.length < 27 || buffer.toString("latin1", 0, 4) !== "OggS") return buffer;
  const pages = parseOggPages(buffer);
  if (!pages || !pages.length) return buffer;
  const firstPacketParts = [];
  let firstOffset = 0;
  for (const length of pages[0].segmentTable) {
    firstPacketParts.push(pages[0].payload.subarray(firstOffset, firstOffset + length));
    firstOffset += length;
    if (length < 255) break;
  }
  const firstPacket = concat(firstPacketParts);
  const isVorbis = firstPacket[0] === 0x01 && firstPacket.subarray(1, 7).toString("latin1") === "vorbis";
  const isOpus = firstPacket.subarray(0, 8).toString("latin1") === "OpusHead";
  if (!isVorbis && !isOpus) return buffer;
  const headerCount = isVorbis ? 3 : 2;
  const parsed = packetsFromOggPages(pages, headerCount);
  if (!parsed) return buffer;
  const headers = parsed.packets.map((packet) => Buffer.from(packet));
  if (isVorbis) {
    const comment = headers[1];
    if (comment[0] !== 0x03 || comment.subarray(1, 7).toString("latin1") !== "vorbis") return buffer;
    headers[1] = Buffer.from([
      0x03, 0x76, 0x6f, 0x72, 0x62, 0x69, 0x73, // 0x03 + "vorbis"
      0, 0, 0, 0, // vendor length 0
      0, 0, 0, 0, // comment count 0
      0x01, // framing bit
    ]);
  } else {
    if (headers[1].subarray(0, 8).toString("latin1") !== "OpusTags") return buffer;
    headers[1] = Buffer.from([
      0x4f, 0x70, 0x75, 0x73, 0x54, 0x61, 0x67, 0x73, // "OpusTags"
      0, 0, 0, 0, // vendor length 0
      0, 0, 0, 0, // comment count 0
    ]);
  }
  const serial = pages[0].serial;
  const rebuiltHeaders = buildOggPages(headers, serial, 0);
  if (!rebuiltHeaders) return buffer;
  let sequence = rebuiltHeaders.length;
  const tail = [];
  for (let p = parsed.consumedPages; p < pages.length; p += 1) {
    tail.push(rewriteOggPageSequence(pages[p].raw, sequence));
    sequence += 1;
  }
  return concat([...rebuiltHeaders, ...tail]);
}

// WebM/Matroska: replace metadata elements with EBML Void elements of the same
// length, which keeps all sizes and SeekHead offsets intact.
function ebmlVint(buffer, offset, keepMarker) {
  if (offset >= buffer.length) return null;
  const first = buffer[offset];
  if (!first) return null;
  let length = 1;
  let mask = 0x80;
  while (length <= 8 && !(first & mask)) {
    mask >>= 1;
    length += 1;
  }
  if (length > 8 || (keepMarker && length > 4) || offset + length > buffer.length)
    return null;
  let value = BigInt(keepMarker ? first : first & (mask - 1));
  for (let i = 1; i < length; i += 1)
    value = (value << 8n) | BigInt(buffer[offset + i]);
  return { value, length, allOnes: !keepMarker && value === (1n << BigInt(7 * length)) - 1n };
}

function ebmlVoid(length) {
  if (length < 2) return null;
  for (let sizeLength = 1; sizeLength <= 8; sizeLength += 1) {
    const payload = length - 1 - sizeLength;
    if (payload < 0) break;
    const max = 2 ** (7 * sizeLength) - 2;
    if (payload > max) continue;
    const out = Buffer.alloc(length);
    out[0] = 0xec;
    let value = payload;
    for (let i = sizeLength - 1; i >= 0; i -= 1) {
      out[1 + i] = value & 0xff;
      value = Math.floor(value / 256);
    }
    out[1] |= 0x80 >> (sizeLength - 1);
    return out;
  }
  return null;
}

function stripWebm(buffer) {
  if (buffer.length < 8 || buffer[0] !== 0x1a || buffer[1] !== 0x45) return buffer;
  const INFO = 0x1549a966n;
  const TAGS = 0x1254c367n;
  const SEGMENT = 0x18538067n;
  const DROP_IN_INFO = new Set([0x7ba9n, 0x4d80n, 0x5741n, 0x4461n]);
  const parts = [];
  const invalid = Symbol("invalid");

  function headerAt(offset, end) {
    const id = ebmlVint(buffer, offset, true);
    if (!id) return null;
    const sizeStart = offset + id.length;
    if (sizeStart >= end) return null;
    const size = ebmlVint(buffer, sizeStart, false);
    if (!size) return null;
    const payloadStart = sizeStart + size.length;
    if (payloadStart > end) return null;
    const known = !size.allOnes;
    const payloadEnd = known ? payloadStart + Number(size.value) : end;
    if (known && (!Number.isSafeInteger(payloadEnd) || payloadEnd > end)) return null;
    return {
      id: id.value,
      start: offset,
      payloadStart,
      known,
      payloadEnd,
      end: payloadEnd,
    };
  }

  function scrubChildren(start, end, dropSet, rewrite) {
    const out = [];
    let i = start;
    while (i < end) {
      const header = headerAt(i, end);
      if (!header) return invalid;
      if (!header.known) return invalid;
      const elementEnd = header.payloadEnd;
      if (dropSet && dropSet.has(header.id)) {
        const blank = ebmlVoid(elementEnd - i);
        if (!blank) return invalid;
        out.push(blank);
      } else if (rewrite && rewrite.has(header.id)) {
        const inner = scrubChildren(
          header.payloadStart,
          elementEnd,
          header.id === INFO ? DROP_IN_INFO : new Set(),
          new Set(),
        );
        if (inner === invalid) return invalid;
        out.push(buffer.subarray(i, header.payloadStart), inner);
      } else {
        out.push(buffer.subarray(i, elementEnd));
      }
      i = elementEnd;
    }
    if (i !== end) return invalid;
    return concat(out);
  }

  // Top-level EBML header then Segment.
  const first = headerAt(0, buffer.length);
  if (!first || !first.known) return buffer;
  parts.push(buffer.subarray(0, first.end));
  let i = first.end;
  let sawSegment = false;
  while (i < buffer.length) {
    const header = headerAt(i, buffer.length);
    if (!header) return buffer;
    if (header.id === SEGMENT) {
      sawSegment = true;
      const segmentEnd = header.known ? header.payloadEnd : buffer.length;
      const scrubbed = scrubChildren(
        header.payloadStart,
        segmentEnd,
        new Set([TAGS]),
        new Set([INFO]),
      );
      if (scrubbed === invalid) return buffer;
      parts.push(buffer.subarray(i, header.payloadStart), scrubbed);
      i = segmentEnd;
      if (header.known) break;
    } else {
      if (!header.known) return buffer;
      parts.push(buffer.subarray(i, header.payloadEnd));
      i = header.payloadEnd;
    }
  }
  if (!sawSegment) return buffer;
  if (i < buffer.length) parts.push(buffer.subarray(i));
  const result = concat(parts);
  return result;
}

// ISO BMFF (MP4/M4A/MOV/3GP): drop user-data/meta boxes and zero creation times.
const ISO_CONTAINERS = new Set([
  "moov",
  "trak",
  "mdia",
  "minf",
  "stbl",
  "edts",
  "dinf",
  "mvex",
  "moof",
  "traf",
  "mfra",
  "tref",
  "strk",
  "ipro",
  "sinf",
  "schi",
]);
const ISO_DROP_BOXES = new Set(["udta", "meta", "XMP_", "ID32", "ilst", "free", "skip"]);
const XMP_UUID = Buffer.from("be7acfcb97a942e89c71999491e3afac", "hex");

function scrubIsoBox(type, payload) {
  if (
    (type === "mvhd" || type === "tkhd" || type === "mdhd") &&
    payload.length >= 8
  ) {
    const out = Buffer.from(payload);
    const version = out[0];
    if (version === 1) {
      if (out.length >= 20) out.fill(0, 4, 20);
    } else if (out.length >= 12) out.fill(0, 4, 12);
    return out;
  }
  return payload;
}

function stripIsoBmff(buffer, { avif = false } = {}) {
  if (buffer.length < 12) return buffer;
  let touched = false;
  const output = Buffer.from(buffer);
  const invalid = Symbol("invalid");

  function blankBox(start, headerLength, type) {
    // Keep the box length (so stco/chunk offsets stay valid) and turn it into a
    // padding/free box with no payload.
    const size = buffer.readUInt32BE(start) === 1
      ? Number(buffer.readBigUInt64BE(start + 8))
      : buffer.readUInt32BE(start) === 0
        ? buffer.length - start
        : buffer.readUInt32BE(start);
    output.fill(0, start + headerLength, start + size);
    output.write("free", start + 4, 4, "latin1");
    touched = true;
  }

  function transform(start, end) {
    let i = start;
    while (i + 8 <= end) {
      let size = buffer.readUInt32BE(i);
      let headerLength = 8;
      if (size === 1) {
        if (i + 16 > end) return invalid;
        const big = buffer.readBigUInt64BE(i + 8);
        if (big > BigInt(Number.MAX_SAFE_INTEGER)) return invalid;
        size = Number(big);
        headerLength = 16;
      } else if (size === 0) {
        size = end - i;
      }
      if (size < headerLength || i + size > end) return invalid;
      const type = buffer.toString("latin1", i + 4, i + 8);
      const payloadStart = i + headerLength;
      const boxEnd = i + size;
      if (
        !avif &&
        (ISO_DROP_BOXES.has(type) ||
          (type === "uuid" &&
            buffer.subarray(payloadStart, payloadStart + 16).equals(XMP_UUID)))
      ) {
        blankBox(i, headerLength, type);
        i = boxEnd;
        continue;
      }
      if (!avif && ISO_CONTAINERS.has(type)) {
        const inner = transform(payloadStart, boxEnd);
        if (inner === invalid) return invalid;
        i = boxEnd;
        continue;
      }
      if (!avif && (type === "mvhd" || type === "tkhd" || type === "mdhd")) {
        const scrubbed = scrubIsoBox(
          type,
          buffer.subarray(payloadStart, boxEnd),
        );
        if (scrubbed !== buffer.subarray(payloadStart, boxEnd)) {
          scrubbed.copy(output, payloadStart);
          touched = true;
        }
      }
      i = boxEnd;
    }
    if (i !== end) return invalid;
    return null;
  }

  const result = transform(0, buffer.length);
  if (result === invalid) return buffer;
  return touched ? output : buffer;
}

function stripAvif(buffer) {
  if (buffer.length < 12 || buffer.toString("latin1", 4, 8) !== "ftyp") return buffer;
  // For AVIF, Exif/XMP are optional items. Zero their bytes in place while
  // leaving the image item data untouched, so every decoder still renders it.
  const ranges = [];
  const findMetaItems = (start, end) => {
    let i = start;
    while (i + 8 <= end) {
      let size = buffer.readUInt32BE(i);
      let headerLength = 8;
      if (size === 1) {
        if (i + 16 > end) return;
        const big = buffer.readBigUInt64BE(i + 8);
        if (big > BigInt(Number.MAX_SAFE_INTEGER)) return;
        size = Number(big);
        headerLength = 16;
      } else if (size === 0) size = end - i;
      if (size < headerLength || i + size > end) return;
      const type = buffer.toString("latin1", i + 4, i + 8);
      const payloadStart = i + headerLength;
      const boxEnd = i + size;
      if (type === "meta") parseMeta(payloadStart, boxEnd);
      i = boxEnd;
    }
  };
  function readUInt(buf, offset, bytes) {
    let value = 0;
    for (let i = 0; i < bytes; i += 1) value = value * 256 + buf[offset + i];
    return value;
  }
  function parseMeta(start, end) {
    // meta is a FullBox: version/flags first.
    if (start + 4 > end) return;
    const children = start + 4;
    let itemIds = new Set();
    let locations = [];
    let i = children;
    while (i + 8 <= end) {
      let size = buffer.readUInt32BE(i);
      let headerLength = 8;
      if (size === 1) {
        if (i + 16 > end) return;
        const big = buffer.readBigUInt64BE(i + 8);
        if (big > BigInt(Number.MAX_SAFE_INTEGER)) return;
        size = Number(big);
        headerLength = 16;
      } else if (size === 0) size = end - i;
      if (size < headerLength || i + size > end) return;
      const type = buffer.toString("latin1", i + 4, i + 8);
      const p = i + headerLength;
      const boxEnd = i + size;
      if (type === "iinf") {
        if (p + 4 > boxEnd) return;
        const version = buffer[p];
        let offset = p + 4;
        let count;
        if (version === 0) {
          if (offset + 2 > boxEnd) return;
          count = buffer.readUInt16BE(offset);
          offset += 2;
        } else {
          if (offset + 4 > boxEnd) return;
          count = buffer.readUInt32BE(offset);
          offset += 4;
        }
        for (let n = 0; n < count && offset + 8 <= boxEnd; n += 1) {
          let infeSize = buffer.readUInt32BE(offset);
          let infeHeader = 8;
          if (infeSize === 1) {
            if (offset + 16 > boxEnd) return;
            const big = buffer.readBigUInt64BE(offset + 8);
            if (big > BigInt(Number.MAX_SAFE_INTEGER)) return;
            infeSize = Number(big);
            infeHeader = 16;
          }
          if (infeSize < infeHeader || offset + infeSize > boxEnd) return;
          if (buffer.toString("latin1", offset + 4, offset + 8) === "infe") {
            const q = offset + infeHeader;
            const version2 = buffer[q];
            if (version2 === 2 || version2 === 3) {
              if (q + 4 + 2 + 2 + 4 <= offset + infeSize) {
                const itemId = buffer.readUInt16BE(q + 4);
                const itemType = buffer.toString("latin1", q + 8, q + 12);
                const after = q + 12;
                const nameEnd = buffer.indexOf(0, after);
                let content = "";
                if (nameEnd >= 0 && nameEnd + 1 < offset + infeSize) {
                  const contentStart = nameEnd + 1;
                  const contentEnd = buffer.indexOf(0, contentStart);
                  if (contentEnd >= 0)
                    content = buffer.toString("latin1", contentStart, Math.min(contentEnd, offset + infeSize));
                }
                if (
                  itemType === "Exif" ||
                  itemType === "mime" &&
                    (content === "application/rdf+xml" || content === "application/xml")
                )
                  itemIds.add(itemId);
              }
            }
          }
          offset += infeSize;
        }
      } else if (type === "iloc") {
        locations = parseIloc(p, boxEnd);
      }
      i = boxEnd;
    }
    for (const loc of locations) {
      if (itemIds.has(loc.itemId) && loc.method === 0)
        ranges.push([loc.offset, loc.offset + loc.length]);
    }
    function parseIloc(p, boxEnd) {
      if (p + 8 > boxEnd) return [];
      const version = buffer[p];
      const offsetSize = (buffer[p + 4] >> 4) & 0xf;
      const lengthSize = buffer[p + 4] & 0xf;
      const baseOffsetSize = (buffer[p + 5] >> 4) & 0xf;
      const indexSize = version === 1 || version === 2 ? buffer[p + 5] & 0xf : 0;
      let o = p + 6;
      let count;
      if (version < 2) {
        if (o + 2 > boxEnd) return [];
        count = buffer.readUInt16BE(o);
        o += 2;
      } else {
        if (o + 4 > boxEnd) return [];
        count = buffer.readUInt32BE(o);
        o += 4;
      }
      const out = [];
      for (let n = 0; n < count; n += 1) {
        let itemId;
        if (version < 2) {
          if (o + 2 > boxEnd) break;
          itemId = buffer.readUInt16BE(o);
          o += 2;
        } else {
          if (o + 4 > boxEnd) break;
          itemId = buffer.readUInt32BE(o);
          o += 4;
        }
        let method = 0;
        if (version === 1 || version === 2) {
          if (o + 2 > boxEnd) break;
          method = buffer.readUInt16BE(o) & 0xf;
          o += 2;
        }
        if (o + 2 > boxEnd) break;
        o += 2; // data_reference_index
        let base = 0;
        if (baseOffsetSize > 0) {
          if (o + baseOffsetSize > boxEnd) break;
          base = readUInt(buffer, o, baseOffsetSize);
          o += baseOffsetSize;
        }
        if (o + 2 > boxEnd) break;
        const extentCount = buffer.readUInt16BE(o);
        o += 2;
        for (let e = 0; e < extentCount; e += 1) {
          if (indexSize > 0) o += indexSize;
          if (o + offsetSize + lengthSize > boxEnd) break;
          const offset = offsetSize ? readUInt(buffer, o, offsetSize) : 0;
          o += offsetSize;
          const length = lengthSize ? readUInt(buffer, o, lengthSize) : 0;
          o += lengthSize;
          out.push({ itemId, method, offset: base + offset, length });
        }
      }
      return out;
    }
  }
  findMetaItems(0, buffer.length);
  if (!ranges.length) return buffer;
  const output = Buffer.from(buffer);
  for (const [start, end] of ranges) {
    const from = Math.max(0, start);
    const to = Math.min(output.length, end);
    if (to > from) output.fill(0, from, to);
  }
  return output;
}

export function stripMetadata(input, { mime = "", name = "" } = {}) {
  if (!Buffer.isBuffer(input) || input.length < 4) return input;
  const type = cleanMime(mime);
  const ext = extensionOf(name);
  try {
    if (input[0] === 0xff && input[1] === 0xd8) return stripJpeg(input);
    if (input[0] === 0x89 && input.toString("latin1", 1, 4) === "PNG") return stripPng(input);
    if (
      input.toString("latin1", 0, 6) === "GIF87a" ||
      input.toString("latin1", 0, 6) === "GIF89a"
    )
      return stripGif(input);
    if (input.toString("latin1", 0, 4) === "RIFF") {
      const kind = input.toString("latin1", 8, 12);
      if (kind === "WEBP") return stripWebp(input);
      if (kind === "WAVE") return stripWav(input);
      if (kind === "AVI ") return stripAvi(input);
    }
    if (input.toString("latin1", 0, 4) === "fLaC") return stripFlac(input);
    if (input.toString("latin1", 0, 4) === "OggS") return stripOgg(input);
    if (input[0] === 0x1a && input[1] === 0x45) return stripWebm(input);
    if (input.toString("latin1", 0, 2) === "BM") return stripBmp(input);
    if (
      input.toString("latin1", 0, 3) === "ID3" ||
      type === "audio/mpeg" ||
      type === "audio/mp3" ||
      type === "audio/flac" ||
      ext === "mp3"
    )
      return stripMp3(input);
    if (
      type === "video/mp4" ||
      type === "video/quicktime" ||
      type === "video/3gpp" ||
      type === "audio/mp4" ||
      ["mp4", "m4v", "mov", "m4a", "3gp", "3g2"].includes(ext)
    )
      return stripIsoBmff(input);
    if (type === "image/avif" || ext === "avif") return stripAvif(input);
    if (type === "audio/wav" || type === "audio/x-wav" || ext === "wav")
      return stripWav(input);
  } catch {
    // A malformed file is stored unchanged; decoding/validation belongs to the
    // consumer, not to the metadata cleaner.
  }
  return input;
}

/**
 * Reads an upload stream through the byte limit, strips metadata and returns a
 * fresh stream ready for storage. The caller keeps its own persistence rules.
 */
export async function sanitizeUpload(
  stream,
  { mime = "", name = "", byteLimit = Number.POSITIVE_INFINITY } = {},
) {
  const chunks = [];
  let size = 0;
  for await (const chunk of stream) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += bytes.length;
    if (size > byteLimit) throw new FileTooLarge();
    chunks.push(bytes);
  }
  const raw = concat(chunks);
  const clean = stripMetadata(raw, { mime, name });
  return {
    stream: Readable.from(clean.length ? [clean] : []),
    size: clean.length,
  };
}
