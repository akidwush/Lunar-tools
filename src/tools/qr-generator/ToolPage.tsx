import { LunarColor } from '../../components/LunarColor';
import { LunarSelect, LunarOption } from '../../components/LunarSelect';
import { useState } from 'react';
import { Studio, Copy, save } from '../shared/Local';
import { create, toSvg, dimensions } from './engine';
const modes = [
  ['Tautan', ['url']],
  ['Teks', ['text']],
  ['Wi-Fi', ['ssid', 'security', 'password', 'hidden']],
  ['WhatsApp', ['phone', 'message']],
  ['Email', ['email', 'subject', 'body']],
  ['Kontak', ['name', 'phone', 'email', 'organization']],
] as const;
const types = ['url', 'text', 'wifi', 'whatsapp', 'email', 'contact'];
const labels = {
  url: 'Tautan',
  text: 'Teks',
  ssid: 'Nama Wi-Fi',
  security: 'Keamanan',
  password: 'Kata sandi',
  hidden: 'Jaringan tersembunyi',
  phone: 'Nomor telepon',
  message: 'Pesan',
  email: 'Email',
  subject: 'Subjek',
  body: 'Isi email',
  name: 'Nama',
  organization: 'Organisasi',
};
type QR = ReturnType<typeof create>;
function png(qr: QR, size: number) {
  const canvas = document.createElement('canvas'),
    { cell, offset } = dimensions(qr, size);
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = qr.background;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = qr.foreground;
  for (const [x, y, w] of qr.runs) ctx.fillRect(offset + x * cell, offset + y * cell, w * cell, cell);
  return new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject())));
}
export default function Generator() {
  const [mode, setMode] = useState(0),
    [security, secure] = useState('WPA'),
    [qr, set] = useState<QR>(),
    [size, resize] = useState(1024),
    [error, fail] = useState(''),
    [copied, copy] = useState(false);
  const svg = qr ? toSvg(qr, size) : '';
  function invalidate() { set(undefined); fail(''); copy(false); }
  return (
    <Studio title="QR Generator">
      {qr && (
        <>
          <img alt="Kode QR" src={'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)} />
          <p>
            Versi {qr.version} · {qr.bytes} byte · {qr.ecc}
          </p>
          <label>
            Ukuran ekspor
            <LunarSelect
              value={size}
              onValueChange={selectedValue => {
                resize(+selectedValue);
                copy(false);
              }}
            >
              {[512, 1024, 2048].map((n) => (
                <LunarOption value={n} key={n}>
                  {n} px
                </LunarOption>
              ))}
            </LunarSelect>
          </label>
          <div className="pair">
            <button
              onClick={async () => {
                try {
                  save(await png(qr, size), 'qr.png');
                } catch {
                  fail('Gagal membuat PNG.');
                }
              }}
            >
              Unduh PNG
            </button>
            <button onClick={() => save(new Blob([svg], { type: 'image/svg+xml' }), 'qr.svg')}>
              Unduh SVG
            </button>
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.write([new ClipboardItem({ 'image/png': png(qr, size) })]);
                  copy(true);
                } catch {
                  fail('Gagal menyalin gambar.');
                }
              }}
            >
              {copied ? 'Tersalin' : 'Salin gambar'}
            </button>
            <Copy value={qr.payload} />
          </div>
        </>
      )}
      <form
        autoComplete="off"
        onChange={invalidate}
        onSubmit={(e) => {
          e.preventDefault();
          const fields: Record<string, string> = {};
          new FormData(e.currentTarget).forEach((v, k) => (fields[k] = String(v)));
          try {
            set(create({ type: types[mode], fields, ...fields }));
            fail('');
          } catch (err) {
            fail(err instanceof Error ? err.message : 'Gagal membuat QR.');
          }
        }}
      >
        <label>
          Jenis
          <LunarSelect value={mode} onValueChange={selectedValue => { setMode(+selectedValue); invalidate(); }}>
            {modes.map(([label], i) => (
              <LunarOption key={label} value={i}>
                {label}
              </LunarOption>
            ))}
          </LunarSelect>
        </label>
        <fieldset key={mode}>
          {modes[mode][1].map((key) =>
            key === 'password' && security === 'nopass' ? null : (
              <label key={key} className={key === 'hidden' ? 'check' : ''}>
                {labels[key]}
                {key === 'security' ? (
                  <LunarSelect name={key} value={security} onValueChange={selectedValue => { secure(selectedValue); invalidate(); }}>
                    <LunarOption value="WPA">WPA/WPA2</LunarOption>
                    <LunarOption>WEP</LunarOption>
                    <LunarOption value="nopass">Terbuka</LunarOption>
                  </LunarSelect>
                ) : ['text', 'body', 'message'].includes(key) ? (
                  <textarea name={key} maxLength={2000} />
                ) : (
                  <input
                    name={key}
                    type={key === 'hidden' ? 'checkbox' : key === 'password' ? 'password' : 'text'}
                    maxLength={2000}
                  />
                )}
              </label>
            ),
          )}
        </fieldset>
        <div className="pair">
          <label>
            Warna QR
            <LunarColor name="foreground" defaultValue="#111827" onValueChange={invalidate} />
          </label>
          <label>
            Latar
            <LunarColor name="background" defaultValue="#ffffff" onValueChange={invalidate} />
          </label>
        </div>
        <label>
          Koreksi kesalahan
          <LunarSelect defaultValue="M" name="ecc" onValueChange={invalidate}>
            {['L', 'M', 'Q', 'H'].map((x) => (
              <LunarOption key={x}>{x}</LunarOption>
            ))}
          </LunarSelect>
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="primary">Buat QR</button>
      </form>
    </Studio>
  );
}
