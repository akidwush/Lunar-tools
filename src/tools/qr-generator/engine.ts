import qrcode from 'qrcode-generator';
// The ESM build omits the CommonJS UTF-8 plugin.
qrcode.stringToBytes = (value) => Array.from(new TextEncoder().encode(value));
type Options = {
  type: string;
  fields?: Record<string, string>;
  foreground?: string;
  background?: string;
  ecc?: string;
};
const MAX_BYTES = 2000,
  QUIET = 4;
function validString(value: unknown) {
  const s = String(value ?? '');
  if (/[\uD800-\uDFFF]/u.test(s.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '')))
    throw new Error('Teks mengandung Unicode yang tidak lengkap.');
  return s;
}
const clean = (value: string) => validString(value).trim();
const wifiEscape = (value: string) => validString(value).replace(/([\\;,:\"])/g, '\\$1');
const cardEscape = (value: string) =>
  validString(value)
    .replace(/\\/g, '\\\\')
    .replace(/\r\n?|\n/g, '\\n')
    .replace(/([;,])/g, '\\$1');
const bytes = (value: string) => new TextEncoder().encode(value).length;
function emailAddress(value: string) {
  const email = clean(value);
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) throw new Error('Alamat email belum valid.');
  return email;
}
function buildPayload(type: string, fields: Record<string, string> = {}) {
  let payload;
  switch (type) {
    case 'url': {
      const raw = clean(fields.url);
      if (!raw) throw new Error('Masukkan tautan terlebih dahulu.');
      let url;
      try {
        const hasScheme = /^[a-z][\w+.-]*:/i.test(raw) && !/^[^/:\s]+:\d+(?:[/?#]|$)/.test(raw);
        url = new URL(hasScheme ? raw : 'https://' + raw);
      } catch (_) {
        throw new Error('Tautan belum valid.');
      }
      if (!['https:', 'http:'].includes(url.protocol) || !url.hostname || url.username || url.password)
        throw new Error('Gunakan tautan HTTP/HTTPS tanpa username atau password.');
      payload = url.href;
      break;
    }
    case 'text':
      payload = validString(fields.text);
      if (!payload.trim()) throw new Error('Masukkan teks terlebih dahulu.');
      break;
    case 'wifi': {
      const ssid = validString(fields.ssid),
        security = fields.security || 'WPA',
        password = validString(fields.password);
      if (!ssid.trim() || bytes(ssid) > 32) throw new Error('Nama Wi-Fi harus berisi 1–32 byte UTF-8.');
      if (!['WPA', 'WEP', 'nopass'].includes(security)) throw new Error('Jenis keamanan Wi-Fi tidak valid.');
      if (
        security === 'WPA' &&
        !((password.length >= 8 && password.length <= 63) || /^[0-9a-f]{64}$/i.test(password))
      )
        throw new Error('Password WPA/WPA2 harus 8–63 karakter atau 64 digit HEX.');
      if (security === 'WEP' && !password) throw new Error('Masukkan password WEP.');
      payload = `WIFI:T:${security};S:${wifiEscape(ssid)};${security === 'nopass' ? '' : 'P:' + wifiEscape(password) + ';'}${fields.hidden ? 'H:true;' : ''};`;
      break;
    }
    case 'whatsapp': {
      const phone = clean(fields.phone).replace(/[\s()+.-]/g, '');
      if (!/^[1-9]\d{6,14}$/.test(phone))
        throw new Error('Gunakan nomor internasional, misalnya 628123456789.');
      payload =
        'https://wa.me/' +
        phone +
        (fields.message ? '?text=' + encodeURIComponent(validString(fields.message)) : '');
      break;
    }
    case 'email': {
      const email = emailAddress(fields.email);
      payload =
        'mailto:' +
        encodeURIComponent(email).replace(/%40/g, '@') +
        '?subject=' +
        encodeURIComponent(validString(fields.subject)) +
        '&body=' +
        encodeURIComponent(validString(fields.body));
      break;
    }
    case 'contact': {
      const name = clean(fields.name);
      if (!name) throw new Error('Masukkan nama kontak.');
      const lines = [
        'BEGIN:VCARD',
        'VERSION:3.0',
        'FN:' + cardEscape(name),
        'N:;' + cardEscape(name) + ';;;',
      ];
      if (fields.phone) lines.push('TEL;TYPE=CELL:' + cardEscape(clean(fields.phone)));
      if (fields.email) lines.push('EMAIL:' + cardEscape(emailAddress(fields.email)));
      if (fields.organization) lines.push('ORG:' + cardEscape(fields.organization));
      payload = lines.concat('END:VCARD').join('\r\n');
      break;
    }
    default:
      throw new Error('Jenis QR tidak dikenal.');
  }
  if (bytes(payload) > MAX_BYTES)
    throw new Error('Isi QR maksimal 2.000 byte UTF-8. Ringkas teks atau data kontak.');
  return payload;
}
function color(value: string) {
  if (!/^#[0-9a-f]{6}$/i.test(value)) throw new Error('Warna harus berupa HEX enam digit.');
  return value.toUpperCase();
}
function luminance(hex: string) {
  const c = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function create(options: Options) {
  const payload = buildPayload(options.type || 'url', options.fields),
    foreground = color(options.foreground || '#111827'),
    background = color(options.background || '#FFFFFF'),
    ecc = options.ecc || 'M';
  const fg = luminance(foreground),
    bg = luminance(background),
    contrast = (bg + 0.05) / (fg + 0.05);
  if (fg >= bg || contrast < 4.5)
    throw new Error('Pilih warna QR yang lebih gelap dari background, dengan kontras minimal 4,5:1.');
  if (ecc !== 'L' && ecc !== 'M' && ecc !== 'Q' && ecc !== 'H')
    throw new Error('Level koreksi QR tidak valid.');
  let code;
  try {
    code = qrcode(0, ecc);
    code.addData(payload, 'Byte');
    code.make();
  } catch (_) {
    throw new Error('Data terlalu padat untuk level koreksi ini. Ringkas isi atau pilih koreksi M/L.');
  }
  const count = code.getModuleCount(),
    matrix = Array.from({ length: count }, (_, y) =>
      Array.from({ length: count }, (_, x) => code.isDark(y, x)),
    );
  const runs = [];
  for (let y = 0; y < count; y++) {
    for (let x = 0; x < count; x++) {
      if (!matrix[y][x]) continue;
      const start = x;
      while (x + 1 < count && matrix[y][x + 1]) x++;
      runs.push([start, y, x - start + 1]);
    }
  }
  return {
    payload,
    bytes: bytes(payload),
    matrix,
    runs,
    count,
    version: (count - 17) / 4,
    ecc,
    foreground,
    background,
    contrast,
    quiet: QUIET,
  };
}
function dimensions(qr: ReturnType<typeof create>, size = 1024) {
  if (![512, 1024, 2048].includes(Number(size))) throw new Error('Ukuran ekspor tidak didukung.');
  const extent = qr.count + QUIET * 2,
    cell = Math.floor(size / extent),
    offset = Math.floor((size - qr.count * cell) / 2);
  return { size: Number(size), cell, offset, extent };
}
function toSvg(qr: ReturnType<typeof create>, size = 1024) {
  const d = dimensions(qr, size),
    path = qr.runs.map(([x, y, w]) => `M${x + QUIET} ${y + QUIET}h${w}v1h-${w}z`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${d.size}" height="${d.size}" viewBox="0 0 ${d.extent} ${d.extent}" shape-rendering="crispEdges"><title>QR Code</title><rect width="100%" height="100%" fill="${qr.background}"/><path fill="${qr.foreground}" d="${path}"/></svg>`;
}
export { create, buildPayload, dimensions, toSvg };
