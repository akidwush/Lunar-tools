import type { ImageFormat, MetadataReport, MetadataState } from '../types.ts';
import { LIFE_LIMITS } from './resource-budget.ts';

const MAX_CHUNKS = 4096;
const MAX_TEXT = 16 * 1024;
const MAX_METADATA = 256 * 1024;
const EXIF = 'Exif\0\0';
const XMP = 'http://ns.adobe.com/xap/1.0/\0';
const EXTENDED_XMP = 'http://ns.adobe.com/xmp/extension/\0';
const PNG = [137, 80, 78, 71, 13, 10, 26, 10];
const SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

function word(bytes: Uint8Array, start: number, length: number) {
  let result = '';
  for (let i = 0; i < length && start + i < bytes.length; i++) result += String.fromCharCode(bytes[start + i]);
  return result;
}

function has(bytes: Uint8Array, prefix: string, start = 0) {
  if (start < 0 || prefix.length > bytes.length - start) return false;
  for (let i = 0; i < prefix.length; i++) if (bytes[start + i] !== prefix.charCodeAt(i)) return false;
  return true;
}

function view(bytes: Uint8Array) {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

function safeText(value: string, max = 128) {
  return value.replace(/[\p{Cc}\p{Cf}<>]/gu, '').trim().slice(0, max);
}

class Observations {
  state: MetadataState = 'available';
  dimensions?: MetadataReport['dimensions'];
  png?: MetadataReport['png'];
  webp?: MetadataReport['webp'];
  exif: MetadataReport['exif'] = { state: 'absent' };
  textState: MetadataState = 'absent';
  xmp: MetadataState = 'absent';
  jpeg?: MetadataReport['jpeg'];
  readonly software: MetadataReport['software'][number][] = [];
  readonly keywords = new Set<string>();
  readonly carriers = new Set<MetadataReport['provenance']['carriers'][number]>();
  readonly issues = new Set<string>();
  private readonly format: ImageFormat;

  constructor(format: ImageFormat) { this.format = format; }

  issue(code: string, malformed = true) {
    this.issues.add(code);
    if (malformed) this.state = 'malformed';
    else if (this.state === 'available') this.state = 'unverified';
  }

  addSoftware(source: MetadataReport['software'][number]['source'], raw: string) {
    const value = safeText(raw);
    if (value && this.software.length < 12 && !this.software.some(item => item.source === source && item.value === value)) {
      this.software.push({ source, value });
    }
  }

  report(): MetadataReport {
    return { state: this.state, format: this.format, dimensions: this.dimensions, png: this.png, webp: this.webp, exif: this.exif,
      software: this.software, text: { state: this.textState, keywords: [...this.keywords] }, xmp: this.xmp,
      provenance: { state: this.carriers.size ? 'unverified' : 'absent', carriers: [...this.carriers] },
      jpeg: this.jpeg, issues: [...this.issues] };
  }
}

function exifTags(input: Uint8Array, observations: Observations) {
  const bytes = has(input, EXIF) ? input.subarray(EXIF.length) : input;
  const b = view(bytes);
  function bad() {
    observations.exif = { ...observations.exif, state: 'malformed' };
    observations.issue('exif-invalid-primary-ifd');
  }
  if (bytes.length > MAX_METADATA) {
    if (observations.exif.state === 'absent') observations.exif = { state: 'unverified' };
    observations.issue('exif-budget', false);
    return;
  }
  if (b.byteLength < 8 || (!has(bytes, 'II') && !has(bytes, 'MM'))) return bad();
  const little = bytes[0] === 73;
  const u16 = (p: number) => b.getUint16(p, little);
  const u32 = (p: number) => b.getUint32(p, little);
  const start = u32(4);
  if (u16(2) !== 42 || start < 8 || start > bytes.length - 2) return bad();
  const n = u16(start);
  if (n > 256 || 6 + n * 12 > bytes.length - start) return bad();
  let orientation: number | undefined;
  let software: string | undefined;
  for (let i = 0; i < n; i++) {
    const p = start + 2 + i * 12, tag = u16(p), kind = u16(p + 2), count = u32(p + 4);
    if (tag === 0x0112) {
      if (kind !== 3 || count !== 1 || u16(p + 8) < 1 || u16(p + 8) > 8) return bad();
      orientation = u16(p + 8);
    } else if (tag === 0x0131) {
      if (kind !== 2 || count === 0) return bad();
      const offset = count <= 4 ? p + 8 : u32(p + 8);
      if (count > bytes.length - offset || bytes[offset + count - 1] !== 0) return bad();
      software = word(bytes, offset, Math.min(count - 1, 128)).split('\0')[0];
    }
    // GPS pointers and nested IFDs are deliberately never followed.
  }
  if (observations.exif.state !== 'malformed') observations.exif = { state: 'available', orientation };
  if (software) observations.addSoftware('exif', software);
}

function readXmp(bytes: Uint8Array, findings: Observations) {
  findings.xmp = 'unverified'; // Presence only. No XML, entity processing or signature validation.
  if (bytes.length > MAX_TEXT) {
    findings.issue('xmp-text-budget', false);
    return;
  }
  const text = new TextDecoder().decode(bytes);
  const tag = /<(?:xmp:CreatorTool|tiff:Software)(?:\s[^>]*)?>([^<]{1,128})</i.exec(text);
  const attribute = /(?:xmp:CreatorTool|tiff:Software)\s*=\s*["']([^"'<>]{1,128})["']/i.exec(text);
  const identified = tag?.[1] ?? attribute?.[1];
  if (identified) findings.addSoftware('xmp', identified);
}

function jpeg(bytes: Uint8Array, findings: Observations) {
  const b = view(bytes);
  const tables = new Map<number, NonNullable<MetadataReport['jpeg']>['quantizationTables'][number]>();
  const app = new Set<number>();
  let frame: Omit<NonNullable<MetadataReport['jpeg']>, 'quantizationTables' | 'appMarkers'> | undefined;
  let offset = 2, markers = 0, sawScan = false;
  while (offset < bytes.length && markers++ < MAX_CHUNKS) {
    if (bytes[offset++] !== 0xff) { findings.issue('jpeg-marker-prefix'); break; }
    while (bytes[offset] === 0xff) offset++;
    const marker = bytes[offset++];
    if (marker === 0xd9) break;
    if (marker === 1) continue;
    if (marker === 0 || marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || offset > bytes.length - 2) {
      findings.issue('jpeg-marker-outside-scan');
      break;
    }
    const length = b.getUint16(offset);
    if (length < 2 || length > bytes.length - offset) { findings.issue('jpeg-segment-length'); break; }
    const data = bytes.subarray(offset + 2, offset + length);
    offset += length;
    if (marker === 0xda) {
      sawScan = data.length >= 4 && data[0] > 0 && data.length === 1 + data[0] * 2 + 3 && offset < bytes.length;
      if (!sawScan) findings.issue('jpeg-scan-header');
      break;
    }
    if (marker >= 0xe0 && marker <= 0xef) app.add(marker - 0xe0);
    if (marker === 0xe1 && has(data, EXIF)) exifTags(data, findings);
    if (marker === 0xe1 && has(data, XMP)) readXmp(data.subarray(XMP.length), findings);
    if (marker === 0xe1 && has(data, EXTENDED_XMP)) findings.xmp = 'unverified';
    if (marker === 0xeb && has(data, 'JP') && has(data, 'jumb', 12)) findings.carriers.add('jpeg-app11-jumbf');
    if (SOF.has(marker)) {
      if (frame || data.length < 6 || data[5] < 1 || data.length !== 6 + data[5] * 3) {
        findings.issue('jpeg-frame-component-count');
        continue;
      }
      const dataView = view(data), height = dataView.getUint16(1), width = dataView.getUint16(3);
      if (width === 0) findings.issue('jpeg-frame-width');
      else if (height === 0) findings.issue('jpeg-deferred-height', false);
      else findings.dimensions = { width, height };
      const sampling: NonNullable<MetadataReport['jpeg']>['sampling'][number][] = [];
      const componentIds = new Set<number>();
      for (let i = 6; i < data.length; i += 3) {
        const id = data[i], horizontal = data[i + 1] >> 4, vertical = data[i + 1] & 15, quantizationTable = data[i + 2];
        if (componentIds.has(id) || horizontal < 1 || horizontal > 4 || vertical < 1 || vertical > 4 ||
            quantizationTable > 3) findings.issue('jpeg-frame-sampling');
        componentIds.add(id);
        sampling.push({ id, horizontal, vertical, quantizationTable });
      }
      frame = { precision: data[0], frameMarker: marker, sampling, coefficientSource: 'not-decoded' };
    }
    if (marker === 0xdb) {
      let at = 0;
      const tableView = view(data);
      if (!data.length) findings.issue('jpeg-dqt-empty');
      while (at < data.length) {
        const header = data[at++], bytesPer = (header >> 4) + 1, id = header & 15;
        if (bytesPer > 2 || id > 3 || 64 * bytesPer > data.length - at) {
          findings.issue('jpeg-dqt-length');
          break;
        }
        const zigzag = Array.from({ length: 64 }, (_, i) => bytesPer === 1 ? data[at + i] : tableView.getUint16(at + 2 * i));
        if (zigzag.includes(0)) findings.issue('jpeg-dqt-zero');
        else tables.set(id, { id, precision: bytesPer === 1 ? 8 : 16, zigzag });
        at += 64 * bytesPer;
      }
    }
  }
  if (markers > MAX_CHUNKS) findings.issue('jpeg-marker-budget', false);
  else if (!frame || !sawScan) findings.issue('jpeg-incomplete-header');
  if (frame) findings.jpeg = { ...frame, quantizationTables: [...tables.values()].sort((a, b) => a.id - b.id),
    appMarkers: [...app].sort((a, b) => a - b) };
}

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let i = 0; i < 8; i++) c = (c >>> 1) ^ ((c & 1) ? 0xedb88320 : 0);
  return c;
});

function pngCrc(bytes: Uint8Array, start: number, end: number) {
  let crc = 0xffffffff;
  for (let i = start; i < end; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function pngText(type: string, data: Uint8Array, findings: Observations) {
  const sep = data.indexOf(0);
  function malformed() { findings.textState = 'malformed'; findings.issue('png-text-layout'); }
  if (sep < 1 || sep > 79) { malformed(); return; }
  const key = safeText(word(data, 0, sep), 79);
  if (findings.keywords.size < 32 && key) findings.keywords.add(key);
  if (findings.textState === 'absent') findings.textState = 'available';
  const unverified = () => { if (findings.textState !== 'malformed') findings.textState = 'unverified'; };
  let text = data.subarray(sep + 1);
  if (type === 'zTXt') {
    if (text.length < 2 || text[0] !== 0) { malformed(); return; }
    unverified();
    return;
  }
  if (type === 'iTXt') {
    if (text.length < 4 || text[0] > 1 || text[1] !== 0) { malformed(); return; }
    const languageEnd = text.indexOf(0, 2), titleEnd = languageEnd < 0 ? -1 : text.indexOf(0, languageEnd + 1);
    if (titleEnd < 0) { malformed(); return; }
    if (text[0] === 1) {
      unverified();
      if (key === 'XML:com.adobe.xmp') findings.xmp = 'unverified';
      return;
    }
    text = text.subarray(titleEnd + 1);
  }
  if (key === 'XML:com.adobe.xmp') readXmp(text, findings);
  if (/^(software|creator tool)$/i.test(key)) {
    const capped = text.subarray(0, 512);
    const value = type === 'iTXt' ? new TextDecoder().decode(capped) : word(capped, 0, capped.length);
    findings.addSoftware('png-text', value);
  }
}

function png(bytes: Uint8Array, findings: Observations) {
  const b = view(bytes);
  let offset = 8, chunks = 0, sawData = false, end = false;
  while (offset <= bytes.length - 12 && chunks++ < MAX_CHUNKS) {
    const length = b.getUint32(offset), type = word(bytes, offset + 4, 4), start = offset + 8;
    if (length > 0x7fffffff || length > bytes.length - start - 4) { findings.issue('png-chunk-length'); break; }
    if (offset === 8 && type !== 'IHDR') { findings.issue('png-ihdr-order'); break; }
    const data = bytes.subarray(start, start + length);
    const checksum = b.getUint32(start + length);
    const isText = type === 'tEXt' || type === 'iTXt' || type === 'zTXt';
    const observed = type === 'IHDR' || type === 'IEND' || isText || type === 'eXIf' || type === 'caBX';
    const budget = isText ? MAX_TEXT : MAX_METADATA;
    offset = start + length + 4;
    if (type === 'IDAT') sawData = true;
    if (!observed) continue;
    if (type === 'caBX' && length > 0) findings.carriers.add('png-caBX');
    if (length > budget) {
      findings.issue('png-metadata-budget', false);
      if (type === 'eXIf' && findings.exif.state === 'absent') findings.exif = { state: 'unverified' };
      if (isText && findings.textState !== 'malformed') findings.textState = 'unverified';
      continue;
    }
    if (pngCrc(bytes, start - 4, start + length) !== checksum) {
      findings.issue('png-metadata-crc');
      if (type === 'eXIf') findings.exif = { state: 'malformed' };
      if (isText) findings.textState = 'malformed';
      continue;
    }
    if (type === 'IHDR') {
      if (length !== 13 || findings.dimensions) { findings.issue('png-ihdr-length-or-repeat'); continue; }
      const header = view(data), width = header.getUint32(0), height = header.getUint32(4);
      if (!width || !height || width > 0x7fffffff || height > 0x7fffffff) findings.issue('png-ihdr-dimensions');
      else findings.dimensions = { width, height };
      findings.png = { bitDepth: data[8], colorType: data[9], interlaced: data[12] === 1 };
      if (data[10] !== 0 || data[11] !== 0 || data[12] > 1) findings.issue('png-ihdr-method');
    } else if (type === 'eXIf') exifTags(data, findings);
    else if (type === 'tEXt' || type === 'iTXt' || type === 'zTXt') pngText(type, data, findings);
    else if (type === 'IEND') {
      if (length === 0) end = true;
      else findings.issue('png-iend-length');
      break;
    }
  }
  if (chunks > MAX_CHUNKS) findings.issue('png-chunk-budget', false);
  else if (!findings.dimensions || !sawData || !end) findings.issue('png-incomplete-container');
  if (end && offset !== bytes.length) findings.issue('png-trailing-bytes', false);
}

function uint24(bytes: Uint8Array, i: number) {
  return bytes[i] + bytes[i + 1] * 256 + bytes[i + 2] * 65536;
}

function webp(bytes: Uint8Array, findings: Observations) {
  if (bytes.length < 12) { findings.issue('webp-header-length'); return; }
  const b = view(bytes), end = b.getUint32(4, true) + 8;
  if (end > bytes.length || end < 12 || end % 2) { findings.issue('webp-riff-length'); return; }
  if (end !== bytes.length) findings.issue('webp-trailing-bytes', false);
  let offset = 12, chunks = 0, hasPicture = false, canvas = false;
  let encoding: NonNullable<MetadataReport['webp']>['encoding'] = 'unknown';
  while (offset <= end - 8 && chunks++ < MAX_CHUNKS) {
    const type = word(bytes, offset, 4), length = b.getUint32(offset + 4, true), start = offset + 8;
    if (length + (length % 2) > end - start) { findings.issue('webp-chunk-length'); break; }
    const data = bytes.subarray(start, start + length);
    offset = start + length + (length % 2);
    if (length % 2 && bytes[offset - 1] !== 0) findings.issue('webp-padding-byte');
    if (type === 'VP8X') {
      if (length !== 10 || canvas) findings.issue('webp-vp8x-length-or-repeat');
      else { canvas = true; findings.dimensions = { width: 1 + uint24(data, 4), height: 1 + uint24(data, 7) }; }
    } else if (type === 'VP8L') {
      if (length < 5 || data[0] !== 0x2f || (data[4] & 0xe0) !== 0) findings.issue('webp-vp8l-header');
      else {
        hasPicture = true;
        if (encoding !== 'animated') encoding = 'lossless';
        const packed = view(data).getUint32(1, true);
        if (!canvas) findings.dimensions = { width: 1 + (packed & 0x3fff), height: 1 + ((packed >>> 14) & 0x3fff) };
      }
    } else if (type === 'VP8 ') {
      if (length < 10 || (data[0] & 1) !== 0 || data[3] !== 0x9d || data[4] !== 1 || data[5] !== 0x2a) {
        findings.issue('webp-vp8-header');
      } else {
        hasPicture = true;
        if (encoding !== 'animated') encoding = 'lossy';
        const local = view(data), width = local.getUint16(6, true) & 0x3fff, height = local.getUint16(8, true) & 0x3fff;
        if (!width || !height) findings.issue('webp-vp8-dimensions');
        else if (!canvas) findings.dimensions = { width, height };
      }
    } else if (type === 'ANMF') {
      if (length < 16) findings.issue('webp-frame-header');
      else { hasPicture = true; encoding = 'animated'; findings.issue('webp-animated-frames-not-inspected', false); }
    } else if (type === 'EXIF') exifTags(data, findings);
    else if (type === 'XMP ') readXmp(data, findings);
    else if (type === 'C2PA' && length > 0) findings.carriers.add('webp-C2PA');
  }
  if (chunks > MAX_CHUNKS) findings.issue('webp-chunk-budget', false);
  else if (offset !== end || !findings.dimensions || !hasPicture) findings.issue('webp-incomplete-container');
  findings.webp = { encoding, extended: canvas };
}

export function parseMetadata(bytes?: Uint8Array, maxFileBytes = LIFE_LIMITS.maxFileBytes): MetadataReport {
  const format: ImageFormat = bytes && PNG.every((value, i) => bytes[i] === value) ? 'png'
    : bytes && bytes[0] === 0xff && bytes[1] === 0xd8 ? 'jpeg'
      : bytes && has(bytes, 'RIFF') && has(bytes, 'WEBP', 8) ? 'webp' : 'unknown';
  const observations = new Observations(format);
  if (bytes === undefined) observations.state = 'absent';
  else if (bytes.length > maxFileBytes) observations.issue('file-parser-budget', false);
  else if (format === 'jpeg') jpeg(bytes, observations);
  else if (format === 'png') png(bytes, observations);
  else if (format === 'webp') webp(bytes, observations);
  else observations.issue('unsupported-signature', false);
  return observations.report();
}
