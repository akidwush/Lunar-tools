export const MAX_BYTES = 32 * 1024 * 1024;
const FILE_TYPES = new Set('exe dll pdf doc docx xls xlsx ppt pptx zip rar 7z js mjs html htm php py apk jar bat cmd ps1 vbs scr pif com msi txt rtf csv xml json png jpg jpeg gif bmp mp3 mp4 avi wav webp svg sh bin elf'.split(' '));
const EXECUTABLE = new Set('exe dll scr com bat cmd msi pif js mjs vbs ps1 jar apk sh elf'.split(' '));
const DISGUISE = new Set('jpg jpeg png gif webp pdf doc docx xls xlsx ppt pptx txt rtf mp3 mp4 zip'.split(' '));

type Finding = { name: string; level: 'ok' | 'info' | 'warn' | 'alert'; detail: string; weight: number };
export type Mode = 'url' | 'domain' | 'ip' | 'hash' | 'file';
type Score = 'Rendah' | 'Sedang' | 'Tinggi' | 'Tidak dinilai';
export type Report = { mode: Mode; subject: string; score: number; risk: Score; findings: Finding[]; facts: Record<string, string | number> };

function finding(name: string, detail: string, weight = 0, level: Finding['level'] = weight >= 3 ? 'alert' : weight ? 'warn' : 'ok'): Finding {
  return { name, detail, weight, level };
}

function result(mode: Mode, subject: string, findings: Finding[], facts: Report['facts']): Report {
  const score = findings.reduce((sum, check) => sum + check.weight, 0);
  return { mode, subject, score, findings, facts,
    risk: mode === 'hash' || mode === 'ip' ? 'Tidak dinilai' : score >= 7 ? 'Tinggi' : score >= 3 ? 'Sedang' : 'Rendah' };
}

function webAddress(raw: string) {
  const input = raw.trim();
  if (!input || input.length > 2048 || /[\u0000-\u001F\u007F]/.test(input)) throw Error('Masukkan URL atau domain hingga 2048 karakter.');
  if (/^[a-z][a-z0-9+.-]*:/i.test(input) && !/^https?:\/\//i.test(input) &&
      !/^(?:localhost|[a-z\d-]+(?:\.[a-z\d-]+)+):\d+(?:[/?#]|$)/i.test(input)) throw Error('Gunakan HTTP atau HTTPS.');
  let url: URL;
  try { url = new URL((/^[a-z][a-z0-9+.-]*:\/\//i).test(input) ? input : 'https://' + input); }
  catch { throw Error('URL atau domain tidak valid.'); }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw Error('Gunakan HTTP atau HTTPS.');
  return url;
}

function ipv4(value: string) {
  const octets = value.split('.');
  if (octets.length !== 4 || octets.some((n) => !/^(0|[1-9][0-9]{0,2})$/.test(n) || Number(n) > 255)) return;
  return octets.map(Number);
}

function ipv6(value: string) {
  if (!/^[\da-f:.]+$/i.test(value) || !value.includes(':')) return;
  try { return new URL('http://[' + value + ']').hostname.slice(1, -1); }
  catch { return; }
}

function classify4([first, second, third, fourth]: number[]) {
  if (first === 10 || (first === 172 && second >= 16 && second <= 31) || (first === 192 && second === 168)) return 'Private network';
  if (first === 127) return 'Loopback';
  if (first === 169 && second === 254) return 'Link-local';
  if (first === 100 && second >= 64 && second <= 127) return 'Carrier-grade NAT';
  if (first >= 224 && first <= 239) return 'Multicast';
  if (first === 0) return 'Unspecified / current network';
  if (first === 255 && second === 255 && third === 255 && fourth === 255) return 'Limited broadcast';
  if ((first === 192 && second === 0 && third === 2) || (first === 198 && second === 51 && third === 100) ||
      (first === 203 && second === 0 && third === 113)) return 'Documentation range';
  return 'Public IPv4';
}

function classify6(value: string) {
  if (value === '::') return 'Unspecified';
  if (value === '::1') return 'Loopback';
  if (/^f[cd]/.test(value)) return 'Unique-local';
  if (/^fe[89ab]/.test(value)) return 'Link-local';
  if (/^ff/.test(value)) return 'Multicast';
  if (/^2001:db8(?::|$)/.test(value)) return 'Documentation range';
  if (value.startsWith('::ffff:')) {
    const pairs = value.slice(7).split(':').map((n) => parseInt(n, 16));
    if (pairs.length === 2) return 'IPv4-mapped · ' + classify4(pairs.flatMap((n) => [n >> 8, n & 255]));
  }
  return 'Public IPv6';
}

export function inspectText(mode: Exclude<Mode, 'file'>, raw: string): Report {
  const value = raw.trim();
  if (mode === 'hash') {
    if (!/^(?:[\da-f]{32}|[\da-f]{40}|[\da-f]{64})$/i.test(value)) throw Error('Masukkan hash MD5, SHA-1, atau SHA-256 dalam format heksadesimal.');
    const type = value.length === 32 ? 'MD5' : value.length === 40 ? 'SHA-1' : 'SHA-256';
    return result(mode, value.toLowerCase(), [finding('Format hash', type)], { type, length: value.length });
  }
  if (mode === 'ip') {
    const address = value.replace(/^\[([\da-f:.]+)\]$/i, '$1');
    const octets = ipv4(address), canonical = ipv6(address);
    if (!octets && !canonical) throw Error('Masukkan alamat IPv4 atau IPv6 yang valid.');
    const classification = octets ? classify4(octets) : classify6(canonical ?? '');
    return result(mode, canonical ?? address, [finding('Klasifikasi', classification, 0, 'info')],
      { version: octets ? 'IPv4' : 'IPv6', classification });
  }

  const url = webAddress(value);
  const hostname = url.hostname.toLowerCase().replace(/\.$/, '');
  const labels = hostname.split('.');
  const punycode = labels.some((label) => label.startsWith('xn--'));
  const checks = [
    finding('Punycode', punycode ? 'Domain memuat label punycode.' : 'Tidak ada label punycode.', punycode ? 2 : 0),
    finding('Kedalaman subdomain', String(labels.length) + ' label', labels.length > 4 ? 1 : 0),
  ];
  if (mode === 'domain') {
    if (value.length > 512 || hostname.length > 253 || labels.length < 2 || ipv4(hostname) ||
        labels.some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) throw Error('Masukkan nama domain yang valid.');
    const hyphens = hostname.replace(/[^-]/g, '').length;
    const longest = Math.max(...labels.map((label) => label.length));
    checks.push(finding('Tanda hubung', String(hyphens), hyphens >= 4 ? 1 : 0),
      finding('Panjang label terpanjang', String(longest), longest > 40 ? 1 : 0));
    return result(mode, hostname, checks, { labels: labels.length, tld: labels.at(-1) ?? '', length: hostname.length });
  }

  const http = url.protocol === 'http:', credentials = !!(url.username || url.password);
  const ipHost = !!(ipv4(hostname) || ipv6(hostname.slice(1, -1)));
  const executable = /\.(?:exe|scr|msi|apk|jar|bat|cmd|ps1|vbs|com)(?:$|[?#])/i.test(url.pathname + url.search + url.hash);
  const percentCount = (url.href.match(/%[\da-f]{2}/gi) ?? []).length;
  const unusualPort = !!url.port && url.port !== '80' && url.port !== '443';
  checks.push(finding('Transport', http ? 'HTTP' : 'HTTPS', http ? 1 : 0),
    finding('Kredensial dalam URL', credentials ? 'URL memuat kredensial.' : 'Tidak ada kredensial.', credentials ? 3 : 0),
    finding('Hostname IP', ipHost ? 'Alamat IP literal.' : 'Nama domain.', ipHost ? 2 : 0),
    finding('Target unduhan', executable ? 'Ekstensi eksekusi terdeteksi.' : 'Tidak ada ekstensi eksekusi.', executable ? 2 : 0),
    finding('Encoding URL', String(percentCount) + ' escape', percentCount >= 8 ? 1 : 0),
    finding('Port', url.port || 'default', unusualPort ? 1 : 0));
  return result(mode, url.origin, checks, { hostname, protocol: url.protocol.slice(0, -1), port: url.port || 'default', pathLength: url.pathname.length });
}

const SIGNATURES = [
  [[0x4d, 0x5a], 'MZ Executable', 'application/x-msdownload', 'exe dll scr com'],
  [[0x7f, 0x45, 0x4c, 0x46], 'ELF Executable', 'application/x-elf', 'bin elf'],
  [[0x25, 0x50, 0x44, 0x46], 'PDF Document', 'application/pdf', 'pdf'],
  [[0x50, 0x4b, 0x03, 0x04], 'ZIP Container', 'application/zip', 'zip apk jar docx xlsx pptx'],
  [[0x50, 0x4b, 0x05, 0x06], 'ZIP Container', 'application/zip', 'zip apk jar docx xlsx pptx'],
  [[0x50, 0x4b, 0x07, 0x08], 'ZIP Container', 'application/zip', 'zip apk jar docx xlsx pptx'],
  [[0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], 'OLE Compound Document', 'application/x-ole-storage', 'doc xls ppt msi'],
  [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 'PNG Image', 'image/png', 'png'],
  [[0xff, 0xd8, 0xff], 'JPEG Image', 'image/jpeg', 'jpg jpeg'],
  [[0x47, 0x49, 0x46, 0x38], 'GIF Image', 'image/gif', 'gif'],
  [[0x52, 0x61, 0x72, 0x21], 'RAR Archive', 'application/vnd.rar', 'rar'],
  [[0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c], '7-Zip Archive', 'application/x-7z-compressed', '7z'],
] as const;
const EXPECTED_MIME: Record<string, string[]> = {
  exe: ['application/x-msdownload', 'application/vnd.microsoft.portable-executable'],
  dll: ['application/x-msdownload', 'application/vnd.microsoft.portable-executable'],
  pdf: ['application/pdf'], zip: ['application/zip', 'application/x-zip-compressed'],
  rar: ['application/vnd.rar', 'application/x-rar-compressed'], '7z': ['application/x-7z-compressed'],
  apk: ['application/vnd.android.package-archive', 'application/zip'], jar: ['application/java-archive', 'application/zip'],
  js: ['text/javascript', 'application/javascript', 'text/plain'], mjs: ['text/javascript', 'application/javascript'],
  html: ['text/html', 'text/plain'], htm: ['text/html', 'text/plain'], php: ['application/x-httpd-php', 'text/plain'],
  json: ['application/json', 'text/plain'], xml: ['application/xml', 'text/xml', 'text/plain'],
  txt: ['text/plain'], svg: ['image/svg+xml', 'text/plain'], png: ['image/png'], jpg: ['image/jpeg'],
  jpeg: ['image/jpeg'], gif: ['image/gif'], webp: ['image/webp'], mp4: ['video/mp4'], mp3: ['audio/mpeg'],
  wav: ['audio/wav', 'audio/x-wav'],
};

const PATTERNS = [
  ['PowerShell encoded/hidden command', /powershell(?:\.exe)?[^\r\n]{0,160}(?:-enc(?:odedcommand)?\b|-w(?:indowstyle)?\s+hidden|-nop\b)/gi, 4],
  ['Windows Script Host', /\bWScript\.Shell\b/gi, 4],
  ['Node child_process', /(?:require\s*\(\s*["']child_process["']\s*\)|child_process\.(?:exec|spawn|execFile))/gi, 3],
  ['Shell execution PHP', /\b(?:shell_exec|passthru|proc_open|popen)\s*\(/gi, 3],
  ['eval + base64', /(?:eval\s*\([^)]{0,180}atob|atob\s*\([^)]{0,180}\).{0,180}eval)/gis, 3],
  ['Dynamic Function constructor', /new\s+Function\s*\(/gi, 2],
  ['Hidden iframe', /<iframe[^>]{0,250}(?:display\s*:\s*none|width\s*=\s*["']?0|height\s*=\s*["']?0)/gi, 2],
  ['Script event', /on(?:error|load)\s*=\s*["'][^"']{0,256}(?:eval|fetch|location|document\.cookie)/gi, 2],
  ['eval()', /\beval\s*\(/gi, 1],
] as const;

function magic(bytes: Uint8Array, source: string): readonly [string, string, string] {
  for (const [signature, label, type, extensions] of SIGNATURES) {
    if (signature.every((byte, i) => bytes[i] === byte)) return [label, type, extensions];
  }
  if (bytes.length >= 12 && String.fromCharCode(...bytes.subarray(4, 8)) === 'ftyp') return ['ISO Base Media', 'video/mp4', 'mp4 m4v mov'];
  if (/^(?:<!doctype\s+html|<html|<\?php)/i.test(source)) return ['Web Source', 'text/html', 'html htm php'];
  if (/^(?:#![^\n]*\n)?\s*(?:"use strict";?\s*)?(?:const|let|var|function|import|export)\b/i.test(source)) {
    return ['Script Source', 'text/javascript', 'js mjs ts'];
  }
  return ['Tidak dikenali', 'application/octet-stream', ''];
}

function entropyOf(bytes: Uint8Array) {
  const counts = new Uint32Array(256);
  for (const byte of bytes) counts[byte]++;
  let entropy = 0;
  for (const n of counts) if (n) entropy -= n / bytes.length * Math.log2(n / bytes.length);
  return Number(entropy.toFixed(3));
}

export async function inspectFile(file: File): Promise<Report> {
  const name = file.name.split(/[\\/]/).at(-1) ?? '';
  const segments = name.toLowerCase().split('.').filter(Boolean);
  const ext = segments.length > 1 ? segments.at(-1) ?? '' : '';
  if (!file.size || file.size > MAX_BYTES) throw Error('Pilih file berisi data hingga 32 MiB.');
  if (name.length > 255 || !FILE_TYPES.has(ext)) throw Error('Ekstensi atau nama file tidak didukung.');
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const start = Math.min(bytes.length, 1310720);
  const decode = new TextDecoder();
  const head = bytes.subarray(0, 64);
  const sample = decode.decode(bytes.subarray(0, start)) +
    (start < bytes.length ? '\n' + decode.decode(bytes.subarray(Math.max(start, bytes.length - 262144))) : '');
  const [detectedType, detectedMime, extensions] = magic(head, sample.trimStart().slice(0, 512));
  const disguise = (EXECUTABLE.has(ext) && DISGUISE.has(segments.at(-2) ?? '')) ||
    (DISGUISE.has(ext) && segments.slice(1, -1).some((part) => EXECUTABLE.has(part)));
  const browserMime = file.type.split(';', 1)[0];
  const allowedMime = EXPECTED_MIME[ext];
  const mimeMismatch = !!(browserMime && browserMime !== 'application/octet-stream' && allowedMime && !allowedMime.includes(browserMime));
  const signatureMismatch = !!extensions && !extensions.split(' ').includes(ext);
  const entropy = entropyOf(bytes.subarray(0, 262144));
  const checks = [
    finding('Ekstensi ganda', disguise ? 'Nama memuat ekstensi eksekusi dan ekstensi dokumen atau media.' : 'Tidak ada pola ekstensi ganda.', disguise ? 4 : 0),
    finding('MIME browser', browserMime || 'Tidak tersedia', mimeMismatch ? 1 : 0),
    finding('Signature file', detectedType, signatureMismatch ? 3 : 0, signatureMismatch ? 'alert' : extensions ? 'ok' : 'info'),
    finding('Entropi sampel', entropy + ' bit/byte', entropy >= 7.8 && EXECUTABLE.has(ext) ? 1 : 0),
  ];
  for (const [label, pattern, weight] of PATTERNS) {
    const count = (sample.match(pattern) ?? []).length;
    if (count) checks.push(finding('Pola script', label + ' (' + count + '×)', weight));
  }
  const sha256 = crypto.subtle ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buffer)),
    (b) => b.toString(16).padStart(2, '0')).join('') : 'Web Crypto tidak tersedia';
  return result('file', name, checks, { extension: ext, size: file.size, browserMime, detectedType, detectedMime, entropy, sha256,
    magicNumber: Array.from(head.subarray(0, 16), (b) => b.toString(16).padStart(2, '0')).join(' ').toUpperCase() });
}
