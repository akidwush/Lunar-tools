const ascii = (value: string) => Uint8Array.from(value, c => c.charCodeAt(0));

export function joinBytes(...parts: Uint8Array[]) {
  const bytes = new Uint8Array(parts.reduce((sum, x) => sum + x.length, 0));
  let cursor = 0;
  for (const part of parts) { bytes.set(part, cursor); cursor += part.length; }
  return bytes;
}

function lengthField(length: number, little = false) {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, length, little);
  return bytes;
}

export function jpegSegment(kind: number, payload: Uint8Array) {
  const length = payload.length + 2;
  return joinBytes(Uint8Array.of(255, kind, length >> 8, length & 255), payload);
}

export function pngChunk(type: string, payload: Uint8Array) {
  const content = joinBytes(ascii(type), payload);
  let checksum = 0xffffffff;
  for (const value of content) {
    checksum ^= value;
    for (let bit = 0; bit < 8; bit++) checksum = checksum & 1 ? 0xedb88320 ^ (checksum >>> 1) : checksum >>> 1;
  }
  return joinBytes(lengthField(payload.length), content, lengthField(checksum ^ 0xffffffff));
}

export function exif(little = true) {
  const software = ascii('Lunar fixture\0');
  const b = new Uint8Array(38 + software.length);
  const d = new DataView(b.buffer);
  b.set(ascii(little ? 'II' : 'MM'));
  d.setUint16(2, 42, little);
  d.setUint32(4, 8, little);
  d.setUint16(8, 2, little);
  d.setUint16(10, 0x0112, little); d.setUint16(12, 3, little);
  d.setUint32(14, 1, little); d.setUint16(18, 6, little);
  d.setUint16(22, 0x0131, little); d.setUint16(24, 2, little);
  d.setUint32(26, software.length, little); d.setUint32(30, 38, little);
  b.set(software, 38);
  return b;
}

export function jpegHeader() {
  const quant = Uint8Array.of(0, ...Array.from({ length: 64 }, (_, i) => i + 1));
  const wide = new Uint8Array(129);
  wide[0] = 0x11;
  const table = new DataView(wide.buffer);
  for (let i = 0; i < 64; i++) table.setUint16(1 + 2 * i, 257 + i);
  const scan = jpegSegment(0xda, Uint8Array.of(3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0));
  return joinBytes(Uint8Array.of(255, 216),
    jpegSegment(0xe1, joinBytes(ascii('Exif\0\0'), exif(false))),
    jpegSegment(0xe1, ascii('http://ns.adobe.com/xap/1.0/\0<xmp:CreatorTool>Local XMP</xmp:CreatorTool>')),
    jpegSegment(0xeb, ascii('JP1234560000jumb')),
    jpegSegment(0xdb, joinBytes(quant, wide)),
    jpegSegment(0xc0, Uint8Array.of(8, 0, 24, 0, 32, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1)),
    scan, Uint8Array.of(0, 255, 217));
}

export function pngHeader() {
  const ihdr = joinBytes(lengthField(32), lengthField(24), Uint8Array.of(8, 6, 0, 0, 0));
  return joinBytes(Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10),
    pngChunk('IHDR', ihdr), pngChunk('tEXt', ascii('Software\0Lunar fixture')),
    pngChunk('iTXt', ascii('XML:com.adobe.xmp\0\0\0\0\0<xmp:CreatorTool>LIFE</xmp:CreatorTool>')),
    pngChunk('zTXt', Uint8Array.of(...ascii('Comment'), 0, 0, 0x78)),
    pngChunk('eXIf', exif()), pngChunk('caBX', ascii('carrier')),
    pngChunk('IDAT', Uint8Array.of(0x78, 0x9c)), pngChunk('IEND', new Uint8Array()));
}

function riffChunk(type: string, payload: Uint8Array) {
  return joinBytes(ascii(type), lengthField(payload.length, true), payload, new Uint8Array(payload.length % 2));
}

export function webpHeader() {
  const body = joinBytes(ascii('WEBP'),
    riffChunk('VP8X', Uint8Array.of(0x0c, 0, 0, 0, 31, 0, 0, 23, 0, 0)),
    riffChunk('VP8L', Uint8Array.of(0x2f, 31, 0xc0, 5, 0)),
    riffChunk('EXIF', exif()), riffChunk('XMP ', ascii('<xmp:CreatorTool>Lunar fixture</xmp:CreatorTool>')),
    riffChunk('C2PA', ascii('carrier')));
  return joinBytes(ascii('RIFF'), lengthField(body.length, true), body);
}
