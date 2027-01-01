import sharp from 'sharp';
import { jpegSegment, pngChunk } from '../../ai-image-detector/tests/container-fixtures.ts';

const MIB = 1024 * 1024;
export const fixtureDimensions = { width: 128, height: 96 } as const;
export const largeRasterCases = [
  { format: 'png', size: 25 * MIB },
  { format: 'jpeg', size: 28 * MIB },
  { format: 'webp', size: 32 * MIB },
] as const;
type RasterFormat = typeof largeRasterCases[number]['format'];

// Reuse a bounded segment and make the final segment the size needed for the byte-limit tests.
function extraSegments(bytes: number, overhead: number, make: (payload: Uint8Array) => Uint8Array) {
  const segmentSize = 60 * 1024;
  const copies = Math.floor((bytes - overhead) / segmentSize);
  const full = make(new Uint8Array(segmentSize - overhead));
  const last = make(new Uint8Array(bytes - copies * segmentSize - overhead));
  return [...Array.from({ length: copies }, () => full), last];
}

export async function paddedRaster(format: RasterFormat, size: number) {
  const raster = await sharp({ create: { ...fixtureDimensions, channels: 3, background: '#547994' } })
    .toFormat(format).toBuffer();
  const extra = size - raster.length;
  if (format === 'png') {
    // Private, ancillary, safe-to-copy chunks with valid PNG CRCs before IEND.
    const chunks = extraSegments(extra, 12, payload => pngChunk('luNa', payload));
    return Buffer.concat([raster.subarray(0, -12), ...chunks, raster.subarray(-12)], size);
  }
  if (format === 'jpeg') {
    // Preserve the first JFIF APP0 segment and insert legal COM segments before the scan.
    const before = raster[2] === 0xff && raster[3] === 0xe0 ? 4 + raster.readUInt16BE(4) : 2;
    const comments = extraSegments(extra, 4, payload => jpegSegment(0xfe, payload.fill(0x20)));
    return Buffer.concat([raster.subarray(0, before), ...comments, raster.subarray(before)], size);
  }
  // A well-formed, even-sized RIFF chunk carries the padding inside the WebP container.
  const chunk = Buffer.alloc(extra);
  chunk.write('JUNK', 'ascii');
  chunk.writeUInt32LE(extra - 8, 4);
  const result = Buffer.concat([raster, chunk], size);
  result.writeUInt32LE(result.length - 8, 4);
  return result;
}
