import { crc32, deflateRawSync } from 'node:zlib';
import sharp from 'sharp';

function archive(files: [string, Buffer][]) {
  const packed: Buffer[] = [], directory: Buffer[] = [];
  let offset = 0;
  for (const [filename, raw] of files) {
    const name = Buffer.from(filename);
    const body = deflateRawSync(raw);
    const header = Buffer.alloc(30 + name.length);
    header.writeUInt32LE(0x04034b50);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(8, 8);
    header.writeUInt32LE(crc32(raw), 14);
    header.writeUInt32LE(body.length, 18);
    header.writeUInt32LE(raw.length, 22);
    header.writeUInt16LE(name.length, 26);
    name.copy(header, 30);
    packed.push(header, body);
    const record = Buffer.alloc(46 + name.length);
    record.writeUInt32LE(0x02014b50);
    record.writeUInt16LE(20, 4);
    header.copy(record, 6, 4, 30);
    record.writeUInt32LE(offset, 42);
    name.copy(record, 46);
    directory.push(record);
    offset += header.length + body.length;
  }
  const central = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...packed, central, end]);
}

export async function motionFixture() {
  const art = [
    ['back hair', '#3d284d', 42, 33, 72, 101, '<path d="M5 89Q0 2 37 3Q74 2 67 101L55 63L43 99L30 68L15 93Z"/>'],
    ['body', '#8056a2', 43, 99, 72, 67, '<path d="M1 66V34Q10 0 36 0Q61 0 71 34V66Z"/>'],
    ['arm', '#db889b', 88, 108, 55, 28, '<path d="M0 1L21 10L52 5L55 15L23 27L0 14Z"/>'],
    ['face', '#f3bba3', 49, 46, 59, 68, '<ellipse cx="30" cy="34" rx="28" ry="32"/>'],
    ['eye', '#241632', 61, 73, 37, 12, '<ellipse cx="4" cy="6" rx="4" ry="5"/><ellipse cx="32" cy="6" rx="4" ry="5"/>'],
    ['mouth', '#a93e65', 71, 95, 17, 8, '<path d="M0 0Q8 8 16 0Q10 14 0 0Z"/>'],
    ['front hair', '#563567', 46, 30, 65, 44, '<path d="M0 43Q1 -1 32 0Q65 0 65 43L53 30L41 41L37 25L15 41L10 29Z"/>'],
  ] as const;
  const manifest = { width: 160, height: 180, stacking: 'bottom-to-top', exportMode: 'trimmed',
    layers: art.map(([name, , x, y], i) => ({ name, file: 'layers/' + i + '.png', x, y })) };
  const files = await Promise.all(art.map(async ([, color, , , w, h, shape], i): Promise<[string, Buffer]> => [
    manifest.layers[i].file,
    await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h +
      '"><g fill="' + color + '">' + shape + '</g></svg>')).png().toBuffer(),
  ]));
  return archive([['manifest.json', Buffer.from(JSON.stringify(manifest))], ...files]);
}
