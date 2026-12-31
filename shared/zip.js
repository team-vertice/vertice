const encoder = new TextEncoder();
const decoder = new TextDecoder();
const EOCD_SIGNATURE = 101010256;
const CENTRAL_SIGNATURE = 33639248;
const LOCAL_SIGNATURE = 67324752;
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 3988292384 ^ value >>> 1 : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();
function crc32(bytes) {
  let crc = 4294967295;
  for (let index = 0; index < bytes.length; index += 1) {
    crc = (CRC_TABLE[(crc ^ bytes[index]) & 255] ^ crc >>> 8) >>> 0;
  }
  return (crc ^ 4294967295) >>> 0;
}
function normalizeZipName(name) {
  return String(name ?? "").replace(/\\/g, "/").replace(/^\.\/+/, "").replace(/^\/+/, "");
}
function writeU16(view, offset, value) {
  view.setUint16(offset, value & 65535, true);
}
function writeU32(view, offset, value) {
  view.setUint32(offset, value >>> 0, true);
}
function dosDateTime(date = /* @__PURE__ */ new Date()) {
  const year = Math.max(1980, date.getFullYear());
  const time = (date.getHours() & 31) << 11 | (date.getMinutes() & 63) << 5 | date.getSeconds() >> 1 & 31;
  const day = (year - 1980 & 127) << 9 | (date.getMonth() + 1 & 15) << 5 | date.getDate() & 31;
  return { time, date: day };
}
function isZipData(data) {
  return data.length >= 4 && data[0] === 80 && data[1] === 75 && (data[2] === 3 || data[2] === 5 || data[2] === 7);
}
function createZip(entries) {
  if (entries.length > 65535)
    throw new Error("O tema tem arquivos demais para um ZIP.");
  const prepared = entries.map((entry) => {
    const name = normalizeZipName(entry.name);
    const nameBytes = encoder.encode(name);
    if (!name || nameBytes.length > 65535)
      throw new Error("Nome de arquivo inv\xE1lido no ZIP.");
    const data = entry.data instanceof Uint8Array ? entry.data : new Uint8Array(entry.data);
    if (data.length > 4294967295)
      throw new Error("Arquivo grande demais para o ZIP.");
    return { nameBytes, data, crc: crc32(data) };
  });
  let localSize = 0;
  let centralSize = 0;
  for (const item of prepared) {
    localSize += 30 + item.nameBytes.length + item.data.length;
    centralSize += 46 + item.nameBytes.length;
  }
  const total = localSize + centralSize + 22;
  if (total > 4294967295)
    throw new Error("Tema grande demais para gerar um ZIP.");
  const output = new Uint8Array(total);
  const view = new DataView(output.buffer);
  const stamp = dosDateTime();
  let cursor = 0;
  const records = [];
  for (const item of prepared) {
    const localOffset = cursor;
    writeU32(view, cursor, LOCAL_SIGNATURE);
    writeU16(view, cursor + 4, 20);
    writeU16(view, cursor + 6, 2048);
    writeU16(view, cursor + 8, 0);
    writeU16(view, cursor + 10, stamp.time);
    writeU16(view, cursor + 12, stamp.date);
    writeU32(view, cursor + 14, item.crc);
    writeU32(view, cursor + 18, item.data.length);
    writeU32(view, cursor + 22, item.data.length);
    writeU16(view, cursor + 26, item.nameBytes.length);
    writeU16(view, cursor + 28, 0);
    cursor += 30;
    output.set(item.nameBytes, cursor);
    cursor += item.nameBytes.length;
    output.set(item.data, cursor);
    cursor += item.data.length;
    records.push({ item, offset: localOffset });
  }
  const centralOffset = cursor;
  for (const { item, offset } of records) {
    writeU32(view, cursor, CENTRAL_SIGNATURE);
    writeU16(view, cursor + 4, 20);
    writeU16(view, cursor + 6, 20);
    writeU16(view, cursor + 8, 2048);
    writeU16(view, cursor + 10, 0);
    writeU16(view, cursor + 12, stamp.time);
    writeU16(view, cursor + 14, stamp.date);
    writeU32(view, cursor + 16, item.crc);
    writeU32(view, cursor + 20, item.data.length);
    writeU32(view, cursor + 24, item.data.length);
    writeU16(view, cursor + 28, item.nameBytes.length);
    writeU16(view, cursor + 30, 0);
    writeU16(view, cursor + 32, 0);
    writeU16(view, cursor + 34, 0);
    writeU16(view, cursor + 36, 0);
    writeU32(view, cursor + 38, 0);
    writeU32(view, cursor + 42, offset);
    cursor += 46;
    output.set(item.nameBytes, cursor);
    cursor += item.nameBytes.length;
  }
  writeU32(view, cursor, EOCD_SIGNATURE);
  writeU16(view, cursor + 4, 0);
  writeU16(view, cursor + 6, 0);
  writeU16(view, cursor + 8, records.length);
  writeU16(view, cursor + 10, records.length);
  writeU32(view, cursor + 12, centralSize);
  writeU32(view, cursor + 16, centralOffset);
  writeU16(view, cursor + 20, 0);
  return output;
}
class DeflateReader {
  bytes;
  pos = 0;
  bitBuffer = 0;
  bitCount = 0;
  constructor(bytes) {
    this.bytes = bytes;
  }
  readBits(count) {
    while (this.bitCount < count) {
      if (this.pos >= this.bytes.length)
        throw new Error("ZIP corrompido: fluxo DEFLATE truncado.");
      this.bitBuffer |= this.bytes[this.pos] << this.bitCount;
      this.bitCount += 8;
      this.pos += 1;
    }
    const value = this.bitBuffer & (1 << count) - 1;
    this.bitBuffer >>>= count;
    this.bitCount -= count;
    return value;
  }
  alignByte() {
    this.bitBuffer = 0;
    this.bitCount = 0;
  }
  readByte() {
    this.alignByte();
    if (this.pos >= this.bytes.length)
      throw new Error("ZIP corrompido: fluxo DEFLATE truncado.");
    return this.bytes[this.pos++];
  }
  readBytes(count) {
    this.alignByte();
    if (this.pos + count > this.bytes.length)
      throw new Error("ZIP corrompido: fluxo DEFLATE truncado.");
    const value = this.bytes.subarray(this.pos, this.pos + count);
    this.pos += count;
    return value;
  }
}
function buildHuffmanTree(lengths) {
  let maxBits = 0;
  for (const length of lengths) if (length > maxBits) maxBits = length;
  const root = {};
  if (maxBits === 0) return root;
  if (maxBits > 15) throw new Error("ZIP corrompido: c\xF3digo DEFLATE inv\xE1lido.");
  const counts = new Array(maxBits + 1).fill(0);
  for (const length of lengths) if (length > 0) counts[length] += 1;
  const nextCode = new Array(maxBits + 1).fill(0);
  let code = 0;
  for (let bits = 1; bits <= maxBits; bits += 1) {
    code = code + counts[bits - 1] << 1;
    nextCode[bits] = code;
  }
  for (let symbol = 0; symbol < lengths.length; symbol += 1) {
    const length = lengths[symbol];
    if (length === 0) continue;
    const current = nextCode[length];
    nextCode[length] += 1;
    let node = root;
    for (let shift = length - 1; shift >= 0; shift -= 1) {
      const bit = current >> shift & 1;
      if (bit) node = node.one ??= {};
      else node = node.zero ??= {};
    }
    node.symbol = symbol;
  }
  return root;
}
function decodeHuffman(reader, tree) {
  let node = tree;
  for (let depth = 0; depth < 16; depth += 1) {
    const bit = reader.readBits(1);
    const next = bit ? node.one : node.zero;
    if (!next) throw new Error("ZIP corrompido: c\xF3digo DEFLATE inv\xE1lido.");
    if (next.symbol !== void 0) return next.symbol;
    node = next;
  }
  throw new Error("ZIP corrompido: c\xF3digo DEFLATE longo demais.");
}
const FIXED_LITERAL_LENGTHS = (() => {
  const lengths = new Array(288).fill(0);
  for (let index = 0; index <= 143; index += 1) lengths[index] = 8;
  for (let index = 144; index <= 255; index += 1) lengths[index] = 9;
  for (let index = 256; index <= 279; index += 1) lengths[index] = 7;
  for (let index = 280; index <= 287; index += 1) lengths[index] = 8;
  return lengths;
})();
const FIXED_DISTANCE_LENGTHS = new Array(32).fill(5);
const FIXED_LITERAL_TREE = buildHuffmanTree(FIXED_LITERAL_LENGTHS);
const FIXED_DISTANCE_TREE = buildHuffmanTree(FIXED_DISTANCE_LENGTHS);
const LENGTH_BASE = [
  3,
  4,
  5,
  6,
  7,
  8,
  9,
  10,
  11,
  13,
  15,
  17,
  19,
  23,
  27,
  31,
  35,
  43,
  51,
  59,
  67,
  83,
  99,
  115,
  131,
  163,
  195,
  227,
  258
];
const LENGTH_EXTRA = [
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  1,
  1,
  1,
  1,
  2,
  2,
  2,
  2,
  3,
  3,
  3,
  3,
  4,
  4,
  4,
  4,
  5,
  5,
  5,
  5,
  0
];
const DISTANCE_BASE = [
  1,
  2,
  3,
  4,
  5,
  7,
  9,
  13,
  17,
  25,
  33,
  49,
  65,
  97,
  129,
  193,
  257,
  385,
  513,
  769,
  1025,
  1537,
  2049,
  3073,
  4097,
  6145,
  8193,
  12289,
  16385,
  24577
];
const DISTANCE_EXTRA = [
  0,
  0,
  0,
  0,
  1,
  1,
  2,
  2,
  3,
  3,
  4,
  4,
  5,
  5,
  6,
  6,
  7,
  7,
  8,
  8,
  9,
  9,
  10,
  10,
  11,
  11,
  12,
  12,
  13,
  13
];
const CODE_LENGTH_ORDER = [
  16,
  17,
  18,
  0,
  8,
  7,
  9,
  6,
  10,
  5,
  11,
  4,
  12,
  3,
  13,
  2,
  14,
  1,
  15
];
function inflateRawFallback(bytes, limit = Infinity) {
  const reader = new DeflateReader(bytes);
  const output = [];
  let finalBlock = false;
  while (!finalBlock) {
    finalBlock = reader.readBits(1) === 1;
    const type = reader.readBits(2);
    if (type === 0) {
      reader.alignByte();
      const length = reader.readByte() | reader.readByte() << 8;
      const inverse = reader.readByte() | reader.readByte() << 8;
      if ((length ^ 65535) !== inverse)
        throw new Error("ZIP corrompido: bloco DEFLATE inv\xE1lido.");
      const literal = reader.readBytes(length);
      if (output.length + literal.length > limit)
        throw new Error("Arquivo grande demais dentro do ZIP.");
      for (let index = 0; index < literal.length; index += 1)
        output.push(literal[index]);
      continue;
    }
    let literalTree;
    let distanceTree;
    if (type === 1) {
      literalTree = FIXED_LITERAL_TREE;
      distanceTree = FIXED_DISTANCE_TREE;
    } else if (type === 2) {
      const literalCount = reader.readBits(5) + 257;
      const distanceCount = reader.readBits(5) + 1;
      const codeCount = reader.readBits(4) + 4;
      const codeLengths = new Array(19).fill(0);
      for (let index = 0; index < codeCount; index += 1)
        codeLengths[CODE_LENGTH_ORDER[index]] = reader.readBits(3);
      const codeTree = buildHuffmanTree(codeLengths);
      const lengths = [];
      const total = literalCount + distanceCount;
      while (lengths.length < total) {
        const symbol = decodeHuffman(reader, codeTree);
        if (symbol <= 15) {
          lengths.push(symbol);
          continue;
        }
        let repeat = 0;
        let value = 0;
        if (symbol === 16) {
          if (!lengths.length)
            throw new Error("ZIP corrompido: repeti\xE7\xE3o DEFLATE inv\xE1lida.");
          value = lengths[lengths.length - 1];
          repeat = 3 + reader.readBits(2);
        } else if (symbol === 17) {
          repeat = 3 + reader.readBits(3);
        } else if (symbol === 18) {
          repeat = 11 + reader.readBits(7);
        } else {
          throw new Error("ZIP corrompido: c\xF3digo de comprimento inv\xE1lido.");
        }
        if (lengths.length + repeat > total)
          throw new Error("ZIP corrompido: comprimento DEFLATE inv\xE1lido.");
        for (let index = 0; index < repeat; index += 1)
          lengths.push(value);
      }
      literalTree = buildHuffmanTree(lengths.slice(0, literalCount));
      distanceTree = buildHuffmanTree(lengths.slice(literalCount));
    } else {
      throw new Error("ZIP corrompido: tipo de bloco DEFLATE inv\xE1lido.");
    }
    while (true) {
      const symbol = decodeHuffman(reader, literalTree);
      if (symbol < 256) {
        if (output.length + 1 > limit)
          throw new Error("Arquivo grande demais dentro do ZIP.");
        output.push(symbol);
        continue;
      }
      if (symbol === 256) break;
      if (symbol > 285)
        throw new Error("ZIP corrompido: s\xEDmbolo DEFLATE inv\xE1lido.");
      const lengthIndex = symbol - 257;
      const length = LENGTH_BASE[lengthIndex] + reader.readBits(LENGTH_EXTRA[lengthIndex]);
      const distanceSymbol = decodeHuffman(reader, distanceTree);
      if (distanceSymbol > 29)
        throw new Error("ZIP corrompido: dist\xE2ncia DEFLATE inv\xE1lida.");
      const distance = DISTANCE_BASE[distanceSymbol] + reader.readBits(DISTANCE_EXTRA[distanceSymbol]);
      if (distance <= 0 || distance > output.length)
        throw new Error("ZIP corrompido: refer\xEAncia DEFLATE inv\xE1lida.");
      if (output.length + length > limit)
        throw new Error("Arquivo grande demais dentro do ZIP.");
      for (let index = 0; index < length; index += 1)
        output.push(output[output.length - distance]);
    }
  }
  return Uint8Array.from(output);
}
async function inflateRaw(bytes, limit = Infinity) {
  const Decompression = globalThis.DecompressionStream;
  if (typeof Decompression !== "function")
    return inflateRawFallback(bytes, limit);
  const stream = new Decompression("deflate-raw");
  const writer = stream.writable.getWriter();
  const write = writer.write(bytes).then(() => writer.close());
  const reader = stream.readable.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      const chunk = value instanceof Uint8Array ? value : new Uint8Array(value);
      total += chunk.length;
      if (total > limit) {
        await reader.cancel().catch(() => {});
        throw new Error("Arquivo grande demais dentro do ZIP.");
      }
      chunks.push(chunk);
    }
    await write;
  } finally {
    reader.releaseLock();
  }
  const output = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.length;
  }
  return output;
}
async function readZip(input, options = {}) {
  const maxFiles = Number(options.maxFiles) > 0 ? Number(options.maxFiles) : Infinity;
  const maxTotalBytes =
    Number(options.maxTotalBytes) > 0 ? Number(options.maxTotalBytes) : Infinity;
  const maxFileBytes =
    Number(options.maxFileBytes) > 0 ? Number(options.maxFileBytes) : Infinity;
  const data = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (data.length < 22)
    throw new Error("Arquivo ZIP inv\xE1lido ou vazio.");
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let eocd = -1;
  const minimum = Math.max(0, data.length - 22 - 65535);
  for (let index = data.length - 22; index >= minimum; index -= 1) {
    if (view.getUint32(index, true) === EOCD_SIGNATURE) {
      eocd = index;
      break;
    }
  }
  if (eocd < 0) throw new Error("Arquivo ZIP inv\xE1lido (fim n\xE3o encontrado).");
  const disk = view.getUint16(eocd + 4, true);
  const centralDisk = view.getUint16(eocd + 6, true);
  const entries = view.getUint16(eocd + 10, true);
  const centralSize = view.getUint32(eocd + 12, true);
  const centralOffset = view.getUint32(eocd + 16, true);
  if (disk !== 0 || centralDisk !== 0 || entries === 65535 || centralSize === 4294967295 || centralOffset === 4294967295)
    throw new Error("ZIP com m\xFAltiplos volumes ou ZIP64 n\xE3o \xE9 suportado.");
  if (entries > maxFiles)
    throw new Error("O ZIP tem arquivos demais.");
  if (centralOffset + centralSize > data.length)
    throw new Error("Arquivo ZIP corrompido.");
  const files = /* @__PURE__ */ new Map();
  let cursor = centralOffset;
  let totalBytes = 0;
  for (let index = 0; index < entries; index += 1) {
    if (cursor + 46 > data.length || view.getUint32(cursor, true) !== CENTRAL_SIGNATURE)
      throw new Error("Diret\xF3rio central do ZIP inv\xE1lido.");
    const flags = view.getUint16(cursor + 8, true);
    const method = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const localOffset = view.getUint32(cursor + 42, true);
    if (cursor + 46 + nameLength > data.length)
      throw new Error("Nome de arquivo inv\xE1lido no ZIP.");
    const rawName = decoder.decode(
      data.subarray(cursor + 46, cursor + 46 + nameLength)
    );
    cursor += 46 + nameLength + extraLength + commentLength;
    const name = normalizeZipName(rawName);
    if (!name || name.endsWith("/") || name.startsWith("__MACOSX/") || name.split("/").includes("__MACOSX"))
      continue;
    if (flags & 1)
      throw new Error("ZIP protegido por senha n\xE3o \xE9 suportado.");
    if (uncompressedSize > maxFileBytes)
      throw new Error(`Arquivo grande demais no ZIP: ${name}.`);
    if (totalBytes + uncompressedSize > maxTotalBytes)
      throw new Error("Conte\xFAdo descompactado grande demais no ZIP.");
    if (localOffset + 30 > data.length || view.getUint32(localOffset, true) !== LOCAL_SIGNATURE)
      throw new Error("Cabe\xE7alho local do ZIP inv\xE1lido.");
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    if (dataStart + compressedSize > data.length)
      throw new Error(`Conte\xFAdo truncado no ZIP: ${name}.`);
    const compressed = data.subarray(dataStart, dataStart + compressedSize);
    let bytes;
    if (method === 0) bytes = compressed.slice();
    else if (method === 8)
      bytes = await inflateRaw(compressed, maxFileBytes);
    else throw new Error(`M\xE9todo de compress\xE3o ZIP n\xE3o suportado (${method}).`);
    if (bytes.length !== uncompressedSize && uncompressedSize !== 0)
      throw new Error(`Tamanho inv\xE1lido no ZIP: ${name}.`);
    if (bytes.length > maxFileBytes)
      throw new Error(`Arquivo grande demais no ZIP: ${name}.`);
    totalBytes += bytes.length;
    if (totalBytes > maxTotalBytes)
      throw new Error("Conte\xFAdo descompactado grande demais no ZIP.");
    files.set(name, bytes);
  }
  return files;
}
export {
  createZip,
  isZipData,
  readZip
};
