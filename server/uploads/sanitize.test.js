import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { describe, it } from "node:test";
import { FileTooLarge } from "../chat/storage.js";
import { sanitizeUpload, stripMetadata } from "./sanitize.js";

const SEGREDO = Buffer.from("SEGREDO");

function jpegWithMetadata() {
  const app1Payload = Buffer.concat([Buffer.from("Exif\0\0", "latin1"), SEGREDO]);
  const app0Payload = Buffer.from("JFIF\0\x01\x01\0\0\x01\0\x01\0\0", "latin1");
  const comment = Buffer.from("comentario secreto", "latin1");
  const segment = (marker, payload) => {
    const header = Buffer.alloc(4);
    header[0] = 0xff;
    header[1] = marker;
    header.writeUInt16BE(payload.length + 2, 2);
    return Buffer.concat([header, payload]);
  };
  const sosHeader = Buffer.from([0xff, 0xda, 0x00, 0x02]);
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    segment(0xe1, app1Payload),
    segment(0xfe, comment),
    segment(0xe0, app0Payload),
    sosHeader,
    Buffer.from([0x11, 0x22, 0x33, 0xff, 0x00, 0x44]),
    Buffer.from([0xff, 0xd9]),
    SEGREDO,
  ]);
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  return Buffer.concat([
    length,
    Buffer.from(type, "latin1"),
    data,
    Buffer.alloc(4), // CRC (not validated by the metadata stripper)
  ]);
}

function pngWithMetadata() {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([
    signature,
    pngChunk("IHDR", Buffer.alloc(13)),
    pngChunk("tEXt", Buffer.from("Author\0SEGREDO", "latin1")),
    pngChunk("eXIf", SEGREDO),
    pngChunk("iCCP", SEGREDO),
    pngChunk("IDAT", Buffer.from([1, 2, 3])),
    pngChunk("IEND", Buffer.alloc(0)),
    SEGREDO,
  ]);
}

function gifWithMetadata() {
  const header = Buffer.from("GIF89a\x01\x00\x01\x00\x00\x00\x00", "latin1");
  const comment = Buffer.concat([
    Buffer.from([0x21, 0xfe, 0x07]),
    SEGREDO,
    Buffer.from([0x00]),
  ]);
  const xmpApp = Buffer.concat([
    Buffer.from([0x21, 0xff, 0x0b]),
    Buffer.from("XMP DataXMP", "latin1"),
    Buffer.from([0x07]),
    SEGREDO,
    Buffer.from([0x00]),
  ]);
  const loopApp = Buffer.concat([
    Buffer.from([0x21, 0xff, 0x0b]),
    Buffer.from("NETSCAPE2.0", "latin1"),
    Buffer.from([0x03, 0x01, 0x00, 0x00, 0x00]),
  ]);
  const image = Buffer.from([0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 0x44, 0x01, 0, 0x3b], "latin1");
  return Buffer.concat([header, comment, xmpApp, loopApp, image]);
}

function riffChunk(id, data) {
  const header = Buffer.alloc(8);
  header.write(id, 0, 4, "latin1");
  header.writeUInt32LE(data.length, 4);
  const padding = data.length & 1 ? Buffer.alloc(1) : Buffer.alloc(0);
  return Buffer.concat([header, data, padding]);
}

function webpWithMetadata() {
  const vp8x = Buffer.alloc(10);
  vp8x[0] = 0x2c; // ICC + EXIF + XMP flags set
  const body = Buffer.concat([
    Buffer.from("WEBP", "latin1"),
    riffChunk("VP8X", vp8x),
    riffChunk("ICCP", SEGREDO),
    riffChunk("EXIF", SEGREDO),
    riffChunk("XMP ", SEGREDO),
    riffChunk("VP8 ", Buffer.from([1, 2, 3])),
  ]);
  const header = Buffer.alloc(8);
  header.write("RIFF", 0, 4, "latin1");
  header.writeUInt32LE(body.length, 4);
  return Buffer.concat([header, body]);
}

function mp3WithMetadata() {
  const id3 = Buffer.alloc(10);
  id3.write("ID3", 0, 3, "latin1");
  id3[3] = 4;
  const tagBody = Buffer.concat([SEGREDO, Buffer.alloc(20)]);
  id3[6] = (tagBody.length >> 21) & 0x7f;
  id3[7] = (tagBody.length >> 14) & 0x7f;
  id3[8] = (tagBody.length >> 7) & 0x7f;
  id3[9] = tagBody.length & 0x7f;
  const id3v1 = Buffer.alloc(128);
  id3v1.write("TAG", 0, 3, "latin1");
  id3v1.write("Titulo secreto", 3, "latin1");
  return Buffer.concat([id3, tagBody, Buffer.from("FRAME-AUDIO"), id3v1]);
}

function flacWithMetadata() {
  const header = Buffer.from("fLaC", "latin1");
  const block = (type, payload, last = false) => {
    const head = Buffer.from([
      (last ? 0x80 : 0) | type,
      (payload.length >> 16) & 0xff,
      (payload.length >> 8) & 0xff,
      payload.length & 0xff,
    ]);
    return Buffer.concat([head, payload]);
  };
  return Buffer.concat([
    header,
    block(0, Buffer.from("STREAMINFO-DATA"), false),
    block(4, SEGREDO, false), // VORBIS_COMMENT
    block(6, SEGREDO, true), // PICTURE
    Buffer.from("FRAMES", "latin1"),
  ]);
}

function wavWithMetadata() {
  const body = Buffer.concat([
    Buffer.from("WAVE", "latin1"),
    riffChunk("fmt ", Buffer.alloc(16)),
    riffChunk("LIST", Buffer.concat([Buffer.from("INFOINAM", "latin1"), SEGREDO])),
    riffChunk("id3 ", SEGREDO),
    riffChunk("data", Buffer.from("PCM-DATA", "latin1")),
  ]);
  const header = Buffer.alloc(8);
  header.write("RIFF", 0, 4, "latin1");
  header.writeUInt32LE(body.length, 4);
  return Buffer.concat([header, body]);
}

const MP4_BOX = (type, payload) => {
  const header = Buffer.alloc(8);
  header.writeUInt32BE(payload.length + 8, 0);
  header.write(type, 4, 4, "latin1");
  return Buffer.concat([header, payload]);
};

function mp4WithMetadata() {
  const mvhdPayload = Buffer.alloc(24);
  mvhdPayload.writeUInt32BE(111111, 4);
  mvhdPayload.writeUInt32BE(222222, 8);
  const udta = MP4_BOX("udta", MP4_BOX("meta", SEGREDO));
  return Buffer.concat([
    MP4_BOX("ftyp", Buffer.from("isom\0\0\0\0", "latin1")),
    MP4_BOX("moov", Buffer.concat([MP4_BOX("mvhd", mvhdPayload), udta])),
    MP4_BOX("mdat", Buffer.from("VIDEO-DATA", "latin1")),
  ]);
}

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
function oggPage(seq, flags, granule, serial, packet) {
  const segments = [];
  let remaining = packet.length;
  while (remaining >= 255) {
    segments.push(255);
    remaining -= 255;
  }
  segments.push(remaining);
  const header = Buffer.alloc(27);
  header.write("OggS", 0, "latin1");
  header[4] = 0;
  header[5] = flags;
  const gran = Buffer.alloc(8);
  gran.writeBigInt64LE(BigInt(granule));
  gran.copy(header, 6);
  header.writeUInt32LE(serial, 14);
  header.writeUInt32LE(seq, 18);
  header[26] = segments.length;
  const page = Buffer.concat([
    header,
    Buffer.from(segments),
    packet,
  ]);
  page.writeUInt32LE(oggCrc(page), 22);
  return page;
}

function oggWithMetadata() {
  const serial = 12345;
  const head = Buffer.concat([
    Buffer.from("OpusHead", "latin1"),
    Buffer.from([1, 1, 0, 0, 0x80, 0xbb, 0, 0, 0, 0, 0]),
  ]);
  const tags = Buffer.concat([
    Buffer.from("OpusTags", "latin1"),
    Buffer.from([5, 0, 0, 0]),
    Buffer.from("VEND", "latin1"),
    Buffer.from([1, 0, 0, 0]),
    Buffer.from([8, 0, 0, 0]),
    Buffer.from("TITLE=SEGREDO", "latin1"),
  ]);
  return Buffer.concat([
    oggPage(0, 0x02, 0, serial, head),
    oggPage(1, 0x00, 0, serial, tags),
    oggPage(2, 0x04, 1234, serial, Buffer.from("AUDIO-PAGE", "latin1")),
  ]);
}

function webmWithMetadata() {
  const ebmlHeader = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x80]);
  const title = Buffer.concat([
    Buffer.from([0x7b, 0xa9, 0x87]),
    SEGREDO,
  ]);
  const duration = Buffer.concat([
    Buffer.from([0x44, 0x89, 0x88]),
    Buffer.from([0, 0, 0, 0, 0, 0, 0, 10]),
  ]);
  const info = Buffer.concat([
    Buffer.from([0x15, 0x49, 0xa9, 0x66, 0x80 | (title.length + duration.length)]),
    title,
    duration,
  ]);
  const tagsBody = Buffer.concat([Buffer.from([0x80]), SEGREDO]);
  const tags = Buffer.concat([
    Buffer.from([0x12, 0x54, 0xc3, 0x67, 0x80 | tagsBody.length]),
    tagsBody,
  ]);
  return Buffer.concat([
    ebmlHeader,
    Buffer.from([0x18, 0x53, 0x80, 0x67, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]),
    info,
    tags,
  ]);
}

describe("upload metadata sanitizer", () => {
  it("strips JPEG EXIF, comments and trailing payloads", () => {
    const clean = stripMetadata(jpegWithMetadata(), { mime: "image/jpeg" });
    assert.equal(clean.includes(SEGREDO), false);
    assert.deepEqual([...clean.subarray(0, 2)], [0xff, 0xd8]);
    assert.deepEqual([...clean.subarray(-2)], [0xff, 0xd9]);
    assert.ok(clean.includes(Buffer.from("JFIF\0", "latin1")));
    assert.ok(clean.includes(Buffer.from([0x11, 0x22, 0x33, 0xff, 0x00, 0x44])));
  });

  it("strips PNG text, EXIF, time and color-profile metadata chunks", () => {
    const clean = stripMetadata(pngWithMetadata(), { mime: "image/png" });
    assert.equal(clean.includes(SEGREDO), false);
    for (const chunk of ["tEXt", "eXIf", "iCCP"]) assert.equal(clean.includes(Buffer.from(chunk)), false);
    assert.ok(clean.includes(Buffer.from("IHDR")));
    assert.ok(clean.includes(Buffer.from("IDAT")));
    assert.ok(clean.includes(Buffer.from("IEND")));
  });

  it("strips GIF comments and XMP while keeping the animation loop", () => {
    const clean = stripMetadata(gifWithMetadata(), { mime: "image/gif" });
    assert.equal(clean.includes(SEGREDO), false);
    assert.equal(clean.includes(Buffer.from("XMP Data")), false);
    assert.ok(clean.includes(Buffer.from("NETSCAPE2.0")));
    assert.ok(clean.includes(Buffer.from([0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 0x44, 0x01, 0, 0x3b])));
  });

  it("strips WebP EXIF/XMP/ICC and clears the VP8X flags", () => {
    const clean = stripMetadata(webpWithMetadata(), { mime: "image/webp" });
    assert.equal(clean.includes(SEGREDO), false);
    assert.equal(clean.includes(Buffer.from("EXIF")), false);
    assert.equal(clean.includes(Buffer.from("XMP ")), false);
    assert.equal(clean.includes(Buffer.from("ICCP")), false);
    assert.equal(clean.readUInt32LE(4), clean.length - 8);
    // VP8X chunk starts right after RIFF/WEBP.
    assert.equal(clean[12 + 8], 0x2c & ~(0x20 | 0x08 | 0x04));
    assert.ok(clean.includes(Buffer.from([1, 2, 3])));
  });

  it("truncates trailing bytes after a BMP", () => {
    const bmp = Buffer.alloc(20, 0x11);
    bmp.write("BM", 0, 2, "latin1");
    bmp.writeUInt32LE(18, 2);
    bmp.write("TRAILING", 18, "latin1");
    const clean = stripMetadata(bmp, { mime: "image/bmp" });
    assert.equal(clean.length, 18);
    assert.equal(clean.includes(Buffer.from("TRAILING")), false);
  });

  it("strips MP3 ID3v2 and ID3v1 tags without touching frames", () => {
    const clean = stripMetadata(mp3WithMetadata(), { mime: "audio/mpeg", name: "song.mp3" });
    assert.equal(clean.includes(SEGREDO), false);
    assert.equal(clean.includes(Buffer.from("TAG")), false);
    assert.equal(clean.toString("latin1"), "FRAME-AUDIO");
  });

  it("keeps only STREAMINFO in FLAC and preserves audio frames", () => {
    const clean = stripMetadata(flacWithMetadata(), { mime: "audio/flac" });
    assert.equal(clean.includes(SEGREDO), false);
    assert.equal(clean.includes(Buffer.from("STREAMINFO-DATA")), true);
    assert.ok(clean.includes(Buffer.from("FRAMES")));
    // STREAMINFO is now marked as the last metadata block.
    assert.equal(clean[4] & 0x80, 0x80);
  });

  it("removes WAV metadata chunks and updates the RIFF length", () => {
    const clean = stripMetadata(wavWithMetadata(), { mime: "audio/wav" });
    assert.equal(clean.includes(SEGREDO), false);
    assert.equal(clean.includes(Buffer.from("LIST")), false);
    assert.equal(clean.includes(Buffer.from("id3 ")), false);
    assert.ok(clean.includes(Buffer.from("fmt ")));
    assert.ok(clean.includes(Buffer.from("PCM-DATA")));
    assert.equal(clean.readUInt32LE(4), clean.length - 8);
  });

  it("removes MP4 user-data/meta boxes and zeroes creation times", () => {
    const raw = mp4WithMetadata();
    const clean = stripMetadata(raw, { mime: "video/mp4", name: "clip.mp4" });
    assert.equal(clean.includes(SEGREDO), false);
    assert.equal(clean.length, raw.length);
    assert.equal(clean.readUInt32BE(4), raw.readUInt32BE(4));
    // ftyp (16 bytes) + moov header (8) + mvhd header (8) = payload at 32;
    // creation/modification times live at +4 and +8.
    assert.equal(clean.readUInt32BE(36), 0);
    assert.equal(clean.readUInt32BE(40), 0);
    assert.ok(clean.includes(Buffer.from("VIDEO-DATA")));
  });

  it("removes Ogg Opus comment tags while keeping the audio page", () => {
    const raw = oggWithMetadata();
    const clean = stripMetadata(raw, { mime: "audio/ogg", name: "voice.ogg" });
    assert.equal(clean.includes(SEGREDO), false);
    assert.ok(clean.includes(Buffer.from("OpusHead")));
    assert.ok(clean.includes(Buffer.from("OpusTags")));
    assert.ok(clean.includes(Buffer.from("AUDIO-PAGE")));
  });

  it("removes WebM/Matroska Info and Tags metadata without shifting sizes", () => {
    const raw = webmWithMetadata();
    const clean = stripMetadata(raw, { mime: "audio/webm", name: "voice.webm" });
    assert.equal(clean.includes(SEGREDO), false);
    assert.equal(clean.length, raw.length);
    assert.ok(clean.includes(Buffer.from([0x44, 0x89])));
    assert.ok(clean.includes(Buffer.from([0xec])));
  });

  it("passes unknown/malformed files through unchanged", () => {
    const bytes = Buffer.from("just a text file" + SEGREDO.toString(), "utf8");
    assert.equal(stripMetadata(bytes, { mime: "text/plain" }), bytes);
    assert.equal(stripMetadata(Buffer.from("not-a-real-png"), { mime: "image/png" }).toString(), "not-a-real-png");
  });

  it("sanitizes a stream and enforces the byte limit", async () => {
    const source = mp3WithMetadata();
    const result = await sanitizeUpload(Readable.from([source]), {
      mime: "audio/mpeg",
      name: "song.mp3",
      byteLimit: 10_000,
    });
    const chunks = [];
    for await (const chunk of result.stream) chunks.push(chunk);
    const clean = Buffer.concat(chunks);
    assert.equal(result.size, clean.length);
    assert.equal(clean.includes(SEGREDO), false);

    await assert.rejects(
      () =>
        sanitizeUpload(Readable.from([source]), {
          mime: "audio/mpeg",
          byteLimit: 20,
        }),
      FileTooLarge,
    );
  });
});
