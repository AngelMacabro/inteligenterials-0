const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function computeCrc32(bytes: Uint8Array, start = 0, end = bytes.length): number {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function computeAdler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  const MOD = 65521;
  for (let i = 0; i < bytes.length; i++) {
    a = (a + bytes[i]) % MOD;
    b = (b + a) % MOD;
  }
  return ((b << 16) | a) >>> 0;
}

function encodeZlibStored(raw: Uint8Array): Uint8Array<ArrayBuffer> {
  const maxBlock = 65535;
  const numBlocks = Math.max(1, Math.ceil(raw.length / maxBlock));
  const out = new Uint8Array(2 + raw.length + numBlocks * 5 + 4);
  let pos = 0;

  // RFC 1950 zlib header (CM=8 deflate, CINFO=7, FCHECK valid for 0x7801)
  out[pos++] = 0x78;
  out[pos++] = 0x01;

  let offset = 0;
  for (let b = 0; b < numBlocks; b++) {
    const len = Math.min(maxBlock, raw.length - offset);
    const isFinal = b === numBlocks - 1 ? 1 : 0;
    const nlen = ~len & 0xffff;
    out[pos++] = isFinal;
    out[pos++] = len & 0xff;
    out[pos++] = (len >>> 8) & 0xff;
    out[pos++] = nlen & 0xff;
    out[pos++] = (nlen >>> 8) & 0xff;
    if (len > 0) {
      out.set(raw.subarray(offset, offset + len), pos);
      pos += len;
      offset += len;
    }
  }

  const adler = computeAdler32(raw);
  out[pos++] = (adler >>> 24) & 0xff;
  out[pos++] = (adler >>> 16) & 0xff;
  out[pos++] = (adler >>> 8) & 0xff;
  out[pos++] = adler & 0xff;
  return out;
}

async function compressZlib(raw: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  if (typeof CompressionStream !== 'undefined' && typeof Response !== 'undefined') {
    try {
      const cs = new CompressionStream('deflate');
      const writer = cs.writable.getWriter();
      const readPromise = new Response(cs.readable).arrayBuffer();
      const writePromise = writer.write(raw).then(() => writer.close());
      const [buf] = await Promise.all([readPromise, writePromise]);
      const out = new Uint8Array(buf);
      // Verify RFC 1950 zlib header CM=8
      if (out.length >= 6 && (out[0] & 0x0f) === 8) {
        return out;
      }
    } catch {
      // Fall back to RFC 1950 stored-block deflate below
    }
  }
  return encodeZlibStored(raw);
}

function writeChunk(
  out: Uint8Array,
  offset: number,
  type: string,
  data: Uint8Array
): number {
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
  view.setUint32(offset, data.length, false);
  out[offset + 4] = type.charCodeAt(0);
  out[offset + 5] = type.charCodeAt(1);
  out[offset + 6] = type.charCodeAt(2);
  out[offset + 7] = type.charCodeAt(3);
  if (data.length > 0) {
    out.set(data, offset + 8);
  }
  const crc = computeCrc32(out, offset + 4, offset + 8 + data.length);
  view.setUint32(offset + 8 + data.length, crc, false);
  return offset + 12 + data.length;
}

/**
 * Encodes a 16-bit grayscale heightfield into a spec-compliant 16-bit PNG (colorType=0, bitDepth=16).
 */
export async function encodeGray16Png(
  height16: Uint16Array,
  width: number,
  height: number
): Promise<Uint8Array<ArrayBuffer>> {
  const pixelCount = width * height;
  if (width <= 0 || height <= 0 || height16.length < pixelCount) {
    throw new Error(`Invalid 16-bit heightmap dimensions (${width}x${height}, len=${height16.length})`);
  }

  const rowBytes = 1 + width * 2;
  const raw = new Uint8Array(new ArrayBuffer(height * rowBytes));
  for (let y = 0; y < height; y++) {
    const rowStart = y * rowBytes;
    raw[rowStart] = 0; // Filter type 0 (None)
    const srcRow = y * width;
    for (let x = 0; x < width; x++) {
      const v = height16[srcRow + x];
      const dst = rowStart + 1 + x * 2;
      raw[dst] = (v >>> 8) & 0xff;
      raw[dst + 1] = v & 0xff;
    }
  }

  const compressed = await compressZlib(raw);

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdr[8] = 16; // bitDepth = 16
  ihdr[9] = 0;  // colorType = 0 (Grayscale)
  ihdr[10] = 0; // compression = 0
  ihdr[11] = 0; // filter = 0
  ihdr[12] = 0; // interlace = 0

  const totalSize = 8 + (12 + 13) + (12 + compressed.length) + 12;
  const png = new Uint8Array(new ArrayBuffer(totalSize));

  // PNG Magic Signature
  png.set([137, 80, 78, 71, 13, 10, 26, 10], 0);
  let cursor = 8;
  cursor = writeChunk(png, cursor, 'IHDR', ihdr);
  cursor = writeChunk(png, cursor, 'IDAT', compressed);
  writeChunk(png, cursor, 'IEND', new Uint8Array(0));

  return png;
}

export async function encodeGray16PngBlob(
  height16: Uint16Array,
  width: number,
  height: number
): Promise<Blob> {
  const bytes = await encodeGray16Png(height16, width, height);
  return new Blob([bytes], { type: 'image/png' });
}
