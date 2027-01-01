import zlib from 'node:zlib';
const num = (n: number, bytes: number) => {
  const b = Buffer.alloc(bytes);
  if (bytes === 2) b.writeUInt16BE(n & 65535);
  else b.writeUInt32BE(n >>> 0);
  return b;
};
const u16 = (n: number) => num(n, 2),
  u32 = (n: number) => num(n, 4),
  str = (s: string) => Buffer.from(s),
  cat = (...x: Buffer[]) => Buffer.concat(x);
const raw = (v: number[]) => cat(u16(0), Buffer.from(v)),
  rle = (v: number[]) => cat(u16(1), u16(3), Buffer.from([1, ...v]));
const zip = (v: number[]) => cat(u16(2), zlib.deflateSync(Buffer.from(v))),
  pred = (v: number[]) => cat(u16(3), zlib.deflateSync(Buffer.from([v[0], (v[1] - v[0]) & 255])));
const tag = (key: string, body: Buffer) => cat(str('8BIM' + key), u32(body.length), body);
export function psdFixture(damage?: 'codec' | 'offset' | 'metadata' | 'truncated', layerCount?: number) {
  const data = [raw([255, 20]), rle([0, 40]), zip([10, 60]), pred([0, 128])];
  const name = '目/../😀',
    unicode = cat(
      u32(name.length),
      ...Array.from({ length: name.length }, (_, i) => u16(name.charCodeAt(i))),
    );
  const side = layerCount === undefined ? 4 : 32;
  const records: { group?: number; data?: Buffer[]; left?: number; top?: number; opacity: number; hidden?: boolean }[] =
    layerCount === undefined ? [
    { group: 3, opacity: 255 },
    { group: 3, opacity: 255 },
    { data: damage === 'codec' ? [cat(u16(9), data[0].subarray(2)), ...data.slice(1)] : data, opacity: 127, left: -1, top: 1 },
    { data, opacity: 255, left: 1, top: 2 },
    { group: 2, opacity: 255 },
    { group: 1, opacity: 255, hidden: true },
    { opacity: 255 },
  ] : Array.from({ length: layerCount }, (_, index) => ({ data, opacity: 255, left: index, top: index }));
  const blocks = records.map(({ group, data: channels = [], left = 0, top = 0, opacity, hidden }, index) => {
    const extra = cat(
      u32(damage === 'metadata' && index === 2 ? 99999 : 0),
      u32(0),
      Buffer.from([3, 69, 121, 101]),
      tag('luni', unicode),
      ...(group ? [tag('lsct', u32(group))] : []),
    );
    return cat(
      u32(top),
      u32(left),
      u32(top + (channels.length ? 1 : 0)),
      u32(left + (channels.length ? 2 : 0)),
      u16(channels.length),
      ...channels.map((c, i) => cat(u16(i === 3 ? -1 : i), u32(damage === 'offset' && index === 3 && i === 0 ? 0xffffffff : c.length))),
      str('8BIMnorm'),
      Buffer.from([opacity, 0, hidden ? 2 : 0, 0]),
      u32(extra.length),
      extra,
    );
  });
  const info = cat(u16(records.length), ...blocks, ...records.flatMap((item) => item.data || []));
  const section = cat(u32(info.length), info, Buffer.alloc(info.length % 2), u32(0));
  const document = cat(
    str('8BPS'),
    u16(1),
    Buffer.alloc(6),
    u16(4),
    u32(side),
    u32(side),
    u16(8),
    u16(3),
    u32(0),
    u32(0),
    u32(section.length),
    section,
  );
  return damage === 'truncated' ? document.subarray(0, document.length - 12) : document;
}

export function psd16Fixture(tagged = true) {
  const words = (values: number[]) => cat(...values.map(u16));
  const alphaDeltas = [0x8001, 0x1005 - 0x8001, 0xf123, 0x0123 - 0xf123];
  const channels: [number, Buffer][] = [
    [0, cat(u16(0), words([0x1234, 0x1235, 0x00ff, 0xffff]))],
    [1, cat(u16(1), u16(2), u16(5), Buffer.from([253, 0xab, 3, 0x02, 0xff, 0x02, 0x12]))],
    [2, cat(u16(2), zlib.deflateSync(words([0x6543, 0xfedc, 1, 0x8002])))],
    [-1, cat(u16(3), zlib.deflateSync(words(alphaDeltas)))],
    [-2, cat(u16(0), words([0x8005, 0xff01]))],
  ];
  const mask = cat(u32(0), u32(1), u32(2), u32(2), Buffer.from([255, 0, 0, 0]));
  const extra = cat(u32(mask.length), mask, u32(0), Buffer.from([4, 84, 111, 110, 101, 0, 0, 0]));
  const layer = cat(
    u16(1), u32(0), u32(1), u32(2), u32(3), u16(channels.length),
    ...channels.map(([id, data]) => cat(u16(id), u32(data.length))),
    str('8BIMnorm'), Buffer.from([255, 0, 0, 0]), u32(extra.length), extra,
    ...channels.map(([, data]) => data),
  );
  const pad = (block: Buffer, n: number) => Buffer.alloc((n - block.length % n) % n);
  const marker = Buffer.from('a');
  const layerSection = tagged
    ? cat(u32(0), u32(0), tag('shmd', marker), pad(marker, 4), tag('Lr16', layer), pad(layer, 4))
    : cat(u32(layer.length), layer, pad(layer, 2), u32(0));
  return cat(
    str('8BPS'), u16(1), Buffer.alloc(6), u16(3), u32(2), u32(3), u16(16), u16(3),
    u32(0), u32(0), u32(layerSection.length), layerSection,
    u16(0), Buffer.alloc(3 * 2 * 3 * 2), // Merged 16-bit RGB composite.
  );
}
