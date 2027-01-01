import { LunarSelect, LunarOption } from '../../components/LunarSelect';
import { useState, useRef, useEffect } from 'react';
import { save, Studio, useUrl } from '../shared/Local';
import { MAX_SECTIONS, MAX_SECTION_CHARS, type Section, type Payload } from './layout';
import type { Reply } from './worker';

export default function AutoPdf() {
  const [sections, set] = useState<Section[]>([{ title: '', content: '' }]),
    [state, show] = useState<Reply>();
  const worker = useRef<Worker | null>(null);
  const result = state && 'pdf' in state ? state : null;
  const url = useUrl(navigator.pdfViewerEnabled ? result?.pdf : undefined);
  const busy = state && 'progress' in state;
  function stop() {
    worker.current?.terminate();
    worker.current = null;
  }
  useEffect(() => stop, []);
  function generate(form: HTMLFormElement) {
    const fields = new FormData(form);
    const payload: Payload = {
      sections,
      filename: String(fields.get('filename')),
      settings: {
        fontFamily: String(fields.get('fontFamily')),
        paperSize: String(fields.get('paperSize')),
        fontSize: Number(fields.get('fontSize')),
        margin: Number(fields.get('margin')),
        lineHeight: Number(fields.get('lineHeight')),
        startEachSectionOnNewPage: fields.has('break'),
      },
    };
    stop();
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.current = w;
    show({ progress: 0, label: 'Menyiapkan PDF…' });
    w.onerror = () => {
      if (w === worker.current) {
        show({ error: 'Gagal memuat engine PDF.' });
        stop();
      }
    };
    w.onmessage = ({ data }: MessageEvent<Reply>) => {
      if (w !== worker.current) return;
      show(data);
      if (!('progress' in data)) stop();
    };
    w.postMessage(payload);
  }
  return (
    <Studio title="Auto PDF">
      <form
        onChange={() => show(undefined)}
        onSubmit={(e) => {
          e.preventDefault();
          generate(e.currentTarget);
        }}
      >
        <fieldset disabled={!!busy}>
          {sections.map((s, i) => (
            <fieldset key={i}>
              <label>
                Judul bagian {i + 1}
                <input
                  maxLength={180}
                  value={s.title}
                  onChange={(e) =>
                    set(sections.map((item, n) => (n === i ? { ...item, title: e.target.value } : item)))
                  }
                />
              </label>
              <label>
                Isi bagian {i + 1}
                <textarea
                  rows={6}
                  maxLength={MAX_SECTION_CHARS}
                  value={s.content}
                  onChange={(e) =>
                    set(sections.map((item, n) => (n === i ? { ...item, content: e.target.value } : item)))
                  }
                />
              </label>
              {sections.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    show(undefined);
                    set(sections.filter((_, n) => n !== i));
                  }}
                >
                  Hapus bagian {i + 1}
                </button>
              )}
            </fieldset>
          ))}
          {sections.length < MAX_SECTIONS && (
            <button
              type="button"
              onClick={() => {
                show(undefined);
                set([...sections, { title: '', content: '' }]);
              }}
            >
              Tambah bagian
            </button>
          )}
          <div className="pair">
            <label>
              Kertas
              <LunarSelect name="paperSize" onValueChange={() => show(undefined)}>
                <LunarOption>A5</LunarOption>
                <LunarOption>A4</LunarOption>
              </LunarSelect>
            </label>
            <label>
              Font
              <LunarSelect name="fontFamily" onValueChange={() => show(undefined)}>
                <LunarOption>Helvetica</LunarOption>
                <LunarOption>Times-Roman</LunarOption>
              </LunarSelect>
            </label>
            <label>
              Ukuran (pt)
              <input type="number" min="8" max="18" defaultValue="11" name="fontSize" required />
            </label>
            <label>
              Spasi baris
              <input
                type="number"
                min="1.1"
                max="2.2"
                step=".1"
                defaultValue="1.5"
                name="lineHeight"
                required
              />
            </label>
          </div>
          <label>
            Margin (pt)
            <input name="margin" type="number" min="20" max="90" defaultValue="42" required />
          </label>
          <label className="check">
            <input type="checkbox" name="break" defaultChecked />
            Halaman baru tiap bagian
          </label>
          <label>
            Nama file
            <input name="filename" defaultValue="lunar-document" maxLength={64} />
          </label>
          <button className="primary">Buat PDF</button>
        </fieldset>
      </form>
      {state && 'progress' in state && (
        <>
          <progress value={state.progress} aria-label={state.label} />
          <button
            onClick={() => {
              stop();
              show(undefined);
            }}
          >
            Batalkan
          </button>
        </>
      )}
      {state && 'error' in state && <p role="alert">{state.error}</p>}
      {result && (
        <>
          <p>{result.pages} halaman</p>
          {url && <iframe title="Pratinjau PDF" src={url} style={{ width: '100%', height: 400 }} />}
          <button className="primary" type="button" onClick={() => save(result.pdf, result.filename)}>
            Unduh PDF
          </button>
        </>
      )}
    </Studio>
  );
}
