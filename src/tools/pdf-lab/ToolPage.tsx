import { LunarSelect, LunarOption } from '../../components/LunarSelect';
import { ToolFileInput } from '../shared/tool-file-input';
import { useEffect, useRef, useState } from 'react';
import { Studio, save } from '../shared/Local';
import type { Options, Output, Input } from './engine';
import type { Info, Response } from './worker';
import { ranges } from './ranges';
import PageOrganizer from './PageOrganizer';
const modes = {
  merge: 'Gabungkan PDF',
  split: 'Pisahkan PDF',
  organize: 'Atur halaman',
  images: 'Gambar ke PDF',
  watermark: 'Tanda air',
  text: 'Tambahkan teks',
  metadata: 'Metadata',
  forms: 'Formulir',
};
async function read(file: File, images: boolean): Promise<Input> {
  if (!images) return { mime: file.type, bytes: await file.arrayBuffer() };
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw Error();
  const bitmap = await createImageBitmap(file);
  try {
    if (bitmap.width * bitmap.height > 32000000) throw Error();
    if (file.type !== 'image/webp') return { mime: file.type, bytes: await file.arrayBuffer() };
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject())),
    );
    return { mime: 'image/png', bytes: await blob.arrayBuffer() };
  } finally {
    bitmap.close();
  }
}
export default function Lab() {
  const [mode, choose] = useState('merge'),
    [files, update] = useState<File[]>([]),
    [info, describe] = useState<Info>(),
    [outputs, show] = useState<Output[]>([]);
  const [status, tell] = useState(''),
    [error, fail] = useState('');
  const active = useRef<Worker | null>(null);
  const multi = mode === 'merge' || mode === 'images';
  function cancel() {
    active.current?.terminate();
    active.current = null;
    tell('');
  }
  useEffect(() => () => active.current?.terminate(), []);
  function reset() {
    cancel();
    update([]);
    describe(undefined);
    show([]);
    fail('');
  }
  async function process(batch: File[], action: string, options: Options) {
    cancel();
    show([]);
    fail('');
    tell('Membaca file…');
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    active.current = worker;
    function failed(message: string) {
      if (active.current === worker) {
        cancel();
        fail(message);
      }
    }
    worker.onerror = () => failed('Gagal memuat mesin PDF.');
    worker.onmessage = ({ data }: MessageEvent<Response>) => {
      if (worker !== active.current) return;
      if ('label' in data) return tell(data.label);
      if ('error' in data) return failed(data.error);
      if ('info' in data) describe(data.info);
      else show(data.outputs);
      cancel();
    };
    try {
      const inputs: Input[] = [];
      for (const file of batch) {
        inputs.push(await read(file, action === 'images'));
        if (worker !== active.current) return;
      }
      tell('Memproses PDF…');
      worker.postMessage(
        { id: 1, mode: action, files: inputs, options },
        inputs.map((f) => f.bytes),
      );
    } catch {
      failed('File tidak valid atau gambar melebihi 32 MP.');
    }
  }
  function submit(form: HTMLFormElement) {
    const fd = new FormData(form),
      get = (k: string) => String(fd.get(k) ?? '');
    const o: Options = { filename: get('filename') || 'lunar-' + mode };
    if (info) {
      const groups = ranges(get('pages'), info.count);
      if ((get('pages').trim() || mode === 'split' || mode === 'organize') && !groups.length)
        return fail('Rentang halaman tidak valid.');
      if (mode === 'split' && groups.flat().length > Math.max(2000, info.count))
        return fail('Terlalu banyak halaman keluaran.');
      o.groups = groups;
      o.targets = groups.flat();
      o.targetAll = !o.targets.length;
      o.order = Array.from(new Set(o.targets));
      if (mode === 'organize') {
        o.rotations = Object.fromEntries(o.order.map((i) => [i, (+get('rotation') + +get('page-rotation-' + i)) % 360]));
      }
      if (mode === 'metadata')
        Object.assign(o, {
          title: get('title'),
          author: get('author'),
          subject: get('subject'),
          keywords: get('keywords'),
          clear: fd.has('clear'),
        });
      if (mode === 'forms') {
        o.flatten = fd.has('flatten');
        o.values = Object.fromEntries(
          info.fields.flatMap((f, i) => {
            const k = 'field' + i,
              v = typeof f.value === 'boolean' ? fd.has(k) : get(k);
            return v === f.value ? [] : [[f.name, v]];
          }),
        );
      }
    }
    Object.assign(o, {
      text: get('text'),
      size: +get('size'),
      x: get('x'),
      y: get('y'),
      angle: get('angle'),
      opacity: +get('opacity'),
      margin: +get('margin'),
      pageSize: get('pageSize'),
    });
    void process(files, mode, o);
  }
  return (
    <Studio title="PDF Lab">
      <label>
        Operasi
        <LunarSelect
          value={mode}
          onValueChange={selectedValue => {
            reset();
            choose(selectedValue);
          }}
        >
          {Object.entries(modes).map(([id, title]) => (
            <LunarOption key={id} value={id}>
              {title}
            </LunarOption>
          ))}
        </LunarSelect>
      </label>
      <label>
        {mode === 'images' ? 'PNG, JPG, WebP' : 'PDF'} · 250 MB
        <ToolFileInput
          multiple={multi}
          disabled={!!status}
          accept={mode === 'images' ? 'image/png,image/jpeg,image/webp' : 'application/pdf'}
          onChange={(e) => {
            const batch = [...(multi ? files : []), ...Array.from(e.target.files || [])];
            e.target.value = '';
            reset();
            if (batch.reduce((n, f) => n + f.size, 0) > 250 * 1024 ** 2)
              return fail('Total file maksimal 250 MB.');
            update(batch);
            if (batch.length && !multi) void process(batch, 'inspect', { filename: '' });
          }}
        />
      </label>
      {files.map((f, i) => (
        <div key={i} style={{ overflowWrap: 'anywhere' }}>
          {f.name}
          {multi && (
            <div className="pair">
              <button
                disabled={!i || !!status}
                onClick={() => {
                  const next = files.slice();
                  next.splice(i - 1, 2, f, files[i - 1]);
                  update(next);
                  show([]);
                }}
              >
                Naik
              </button>
              <button
                disabled={!!status}
                onClick={() => {
                  update(files.filter((_, n) => i !== n));
                  show([]);
                }}
              >
                Hapus
              </button>
            </div>
          )}
        </div>
      ))}
      {!!files.length && (multi || info) && (
        <form
          key={mode}
          onChange={() => {
            show([]);
            fail('');
          }}
          onSubmit={(e) => {
            e.preventDefault();
            submit(e.currentTarget);
          }}
        >
          <fieldset disabled={!!status}>
            {info && <p>{info.count} halaman</p>}
            {info && ['split', 'text', 'watermark'].includes(mode) && (
              <label>
                {mode === 'split' ? 'Bagian (1-2;3-4)' : 'Halaman (kosong untuk semua)'}
                <input
                  name="pages"
                  maxLength={500}
                  defaultValue={mode === 'split' ? '1-' + info.count : ''}
                />
              </label>
            )}
            {mode === 'organize' && info && (
              <PageOrganizer count={info.count} file={files[0]} invalidate={() => { show([]); fail(''); }} />
            )}
            {mode === 'images' && (
              <div className="pair">
                <label>
                  Kertas
                  <LunarSelect name="pageSize" onValueChange={() => { show([]); fail(''); }}>
                    <LunarOption value="original">Asli</LunarOption>
                    <LunarOption value="a4">A4</LunarOption>
                  </LunarSelect>
                </label>
                <label>
                  Margin (mm)
                  <input type="number" name="margin" min="0" max="90" defaultValue="0" />
                </label>
              </div>
            )}
            {(mode === 'text' || mode === 'watermark') && (
              <>
                <label>
                  Teks
                  <textarea name="text" required maxLength={mode === 'text' ? 1000 : 160} />
                </label>
                <label>
                  Ukuran
                  <input
                    type="number"
                    name="size"
                    defaultValue={mode === 'text' ? 18 : 34}
                    min={mode === 'text' ? 6 : 8}
                    max="96"
                  />
                </label>
                <div className="pair">
                  {mode === 'text' ? (
                    ['x', 'y'].map((k) => (
                      <label key={k}>
                        {k.toUpperCase()} (%)
                        <input name={k} type="number" min="0" max="100" defaultValue="10" />
                      </label>
                    ))
                  ) : (
                    <>
                      <label>
                        Opasitas
                        <input type="number" step=".01" name="opacity" min=".05" max="1" defaultValue=".22" />
                      </label>
                      <label>
                        Sudut (°)
                        <input name="angle" type="number" min="-360" max="360" defaultValue="-35" />
                      </label>
                    </>
                  )}
                </div>
              </>
            )}
            {mode === 'metadata' && info && (
              <>
                {(['title', 'author', 'subject', 'keywords'] as const).map((k, i) => (
                  <label key={k}>
                    {['Judul', 'Penulis', 'Subjek', 'Kata kunci'][i]}
                    <input name={k} defaultValue={info[k]} />
                  </label>
                ))}
                <label className="check">
                  <input type="checkbox" name="clear" />
                  Hapus metadata
                </label>
              </>
            )}
            {mode === 'forms' && info && (
              <>
                {info.fields.map((f, i) => (
                  <label key={i}>
                    {f.name}
                    {typeof f.value === 'boolean' ? (
                      <input name={'field' + i} type="checkbox" defaultChecked={f.value} />
                    ) : f.choices ? (
                      <LunarSelect name={'field' + i} defaultValue={f.value} onValueChange={() => { show([]); fail(''); }}>
                        <LunarOption value="" />
                        {f.choices.map((v) => (
                          <LunarOption key={v}>{v}</LunarOption>
                        ))}
                      </LunarSelect>
                    ) : (
                      <input name={'field' + i} defaultValue={f.value} />
                    )}
                  </label>
                ))}
                <label className="check">
                  <input type="checkbox" name="flatten" />
                  Jadikan teks tetap
                </label>
              </>
            )}
            <label>
              Nama file
              <input name="filename" defaultValue={'lunar-' + mode} maxLength={90} />
            </label>
            <button className="primary">Proses PDF</button>
          </fieldset>
        </form>
      )}
      {status && (
        <>
          <p role="status">{status}</p>
          <button
            onClick={() => {
              if (!info && !multi) reset();
              else cancel();
            }}
          >
            Batalkan
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {outputs.map((o) => (
        <button
          className="primary"
          key={o.name}
          onClick={() => save(new Blob([o.bytes], { type: 'application/pdf' }), o.name)}
        >
          Unduh {o.name}
        </button>
      ))}
    </Studio>
  );
}
