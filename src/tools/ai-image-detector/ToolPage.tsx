import { useRef, useState } from 'react';
import { ImagePlus } from 'lucide-react';
import { useUrl } from '../shared/Local';
import { LIFE_LIMITS } from './core/resource-budget';
import { useLifeAnalysis } from './useLifeAnalysis';
import type { BrowserResult, LifeReply } from './worker';
import '../shared/image-workspace.css';
import './styles.css';

const MiB = 1024 * 1024;
const number = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 });
const scientific = new Intl.NumberFormat('id-ID', { notation: 'scientific', maximumFractionDigits: 2 });
const errorText = {
  'unsupported-format': 'Pilih gambar JPG, PNG, atau WebP.',
  'invalid-file': 'Gambar rusak atau tidak dapat dibaca.',
  'animated-image': 'Pilih gambar statis.',
  'resource-limit': 'Gambar melebihi 24 MiB, 4096 piksel per sisi, atau batas memori.',
  'decoder-unavailable': 'Browser ini belum mendukung analisis gambar lokal.',
  timeout: 'Analisis melewati 60 detik. Buka ulang LIFE untuk mencoba gambar yang lebih kecil.',
  failed: 'Analisis gagal. Coba gambar lain.',
};
const reasons = {
  'calibration-not-validated': 'Kalibrasi asal gambar belum tervalidasi.',
  'small-overview': 'Ukuran gambar terlalu kecil untuk membandingkan pola.',
  'low-opaque-coverage': 'Area gambar yang tidak transparan belum cukup.',
  'dimension-conflict': 'Dimensi piksel berbeda dari header file.',
  'missing-features': 'Sebagian pengukuran tidak tersedia.',
  'outside-calibration': 'Bukti berada di luar rentang kalibrasi.',
};
const extensions = { jpeg: 'JPG', png: 'PNG', webp: 'WebP', unknown: 'Format tidak diketahui' };

function progressValue(progress: Extract<LifeReply, { type: 'progress' }>['progress']) {
  if (progress.stage === 'decode') return { text: 'Memeriksa file gambar', percent: 5 };
  if (progress.stage === 'validate') return { text: 'Memeriksa piksel', percent: 15 };
  if (progress.stage === 'color') return { text: 'Mengukur warna', percent: 15 + 25 * progress.completed / progress.total };
  if (progress.stage === 'metadata') return { text: 'Membaca metadata', percent: 42 };
  if (progress.stage === 'features') return { text: 'Mengukur pola gambar', percent: 45 + 52 * progress.completed / progress.total };
  return { text: 'Menyusun hasil', percent: 100 };
}

function Results({ result }: { result: BrowserResult }) {
  const { estimate, reasons: unavailable, evidence } = result.assessment;
  const ai = estimate ? Math.round(estimate.ai * 100) : null;
  let conclusion = 'Asal gambar belum bisa diperkirakan secara andal.';
  if (ai !== null) {
    conclusion = ai === 50 ? 'Bukti mendukung kedua kemungkinan.'
      : ai > 50 ? 'Model melihat indikasi keterlibatan AI.' : 'Model melihat lebih banyak bukti asal non-AI.';
  }
  return (
    <section className="life-result" aria-labelledby="life-result-heading">
      <h3 id="life-result-heading">Hasil pemeriksaan</h3>
      {ai !== null ? <dl className="life-probabilities">
        <div><dt>Probabilitas keterlibatan AI</dt><dd>{ai}%</dd></div>
        <div><dt>Probabilitas non-AI</dt><dd>{100 - ai}%</dd></div>
      </dl> : <p className="life-verdict">Estimasi tidak tersedia</p>}
      <p>{conclusion}</p>
      <p>Keandalan hasil <strong>{ai === null ? 'Tidak memadai' : 'Rendah'}</strong></p>
      {ai !== null && <p>Model sering keliru pada foto asli dalam pengujian. Periksa sumber gambar.</p>}
      {ai === null && <ul className="life-reasons">
        {unavailable.map(reason => <li key={reason}>{reasons[reason]}</li>)}
      </ul>}
      <details className="life-details">
        <summary>Detail analisis teknis</summary>
        {estimate && <p>Persentase memperkirakan asal gambar secara keseluruhan.</p>}
        {estimate?.aiGenerated != null && estimate.aiEdited !== null && <dl className="life-measurements">
          <div><dt>Dihasilkan AI</dt><dd>{number.format(estimate.aiGenerated * 100)}%</dd></div>
          <div><dt>Disunting AI</dt><dd>{number.format(estimate.aiEdited * 100)}%</dd></div>
        </dl>}
        {estimate && estimate.aiGenerated === null && <p>Bukti validasi belum cukup untuk membedakan gambar generatif dan suntingan AI.</p>}
        {result.provenance === 'unverified' && <p>Deklarasi asal dalam file belum diverifikasi.</p>}
        <dl className="life-measurements">
          <div><dt>Area tidak transparan</dt><dd>{number.format(evidence.opaqueCoverage * 100)}%</dd></div>
          <div><dt>Waktu proses lokal</dt><dd>{number.format(result.processingMs / 1000)} dtk</dd></div>
        </dl>
        {evidence.groups.map(group => (
          <section key={group.id} className="life-evidence-group">
            <h4>{group.label}</h4>
            <dl className="life-measurements">
              {group.signals.map(signal => <div key={signal.label}>
                <dt>{signal.label}</dt>
                <dd>{signal.value === null ? 'Tidak tersedia' :
                  (signal.value !== 0 && Math.abs(signal.value) < 0.001 ? scientific : number).format(signal.value)}</dd>
              </div>)}
            </dl>
          </section>
        ))}
      </details>
    </section>
  );
}

export default function LifeTool() {
  const picker = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File>();
  const [selectionError, setSelectionError] = useState<'invalid-file' | 'resource-limit'>();
  const { ready, job, analyze, cancel, clear } = useLifeAnalysis();
  const screen = job.state === 'finished' ? job.result : undefined;
  const working = job.state === 'working';
  const progress = working ? progressValue(job.progress) : undefined;
  const preview = useUrl(screen?.preview);
  const error = selectionError ?? (job.state === 'error' ? job.reason : undefined);

  function choose(next: File) {
    if (working) return;
    clear();
    if (next.size === 0 || next.size > LIFE_LIMITS.maxFileBytes) {
      setFile(undefined);
      setSelectionError(next.size === 0 ? 'invalid-file' : 'resource-limit');
      return;
    }
    setSelectionError(undefined);
    setFile(next);
  }

  return (
    <section className="local-tool image-workspace life-workspace" data-has-result={screen ? 'true' : 'false'}>
      <h2 className="sr-only">LIFE</h2>
      <div className="life-source">
        <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={working}
          data-testid="life-file" onChange={event => {
            const source = event.currentTarget.files?.[0];
            if (source) choose(source);
            event.currentTarget.value = '';
          }} />
        <div className="image-workspace-stage">
          <div className="image-workspace-canvas life-canvas">
            {screen ? (preview ? <img src={preview} alt="Gambar yang diperiksa" /> : null) : (
              <button className="image-workspace-upload" type="button" disabled={working}
                aria-labelledby="life-picker-title" aria-describedby="life-file-formats" onClick={() => picker.current?.click()}>
                <ImagePlus aria-hidden="true" size={26} /> <strong id="life-picker-title">{file ? 'Ganti gambar' : 'Pilih gambar'}</strong>
                <small id="life-file-formats">JPG, PNG, WebP · 24 MiB</small>
              </button>
            )}
          </div>
          <div className="image-workspace-meta">
            {file && <span className="image-workspace-file" title={file.name}>{file.name}</span>}
            {screen ? <span>{screen.image.width} × {screen.image.height} · {extensions[screen.image.format]}</span> :
              <span>{file ? number.format(file.size / MiB) + ' MiB' : 'Maks. 4096 px per sisi'}</span>}
          </div>
        </div>
        <div className="life-actions">
          {screen && <button type="button" onClick={() => picker.current?.click()}>Ganti gambar</button>}
          <button type="button" className="image-workspace-primary" disabled={!file || working || ready !== 'ready'}
            onClick={() => { if (file) analyze(file); }}>Periksa gambar</button>
          {working && <button type="button" onClick={cancel} disabled={job.cancelling}>Batalkan</button>}
        </div>
        <p role="status" className="life-status">
          {working ? (job.cancelling ? 'Membatalkan pemeriksaan…' : progress?.text) :
            job.state === 'cancelled' ? 'Pemeriksaan dibatalkan.' :
              ready === 'loading' ? 'Menyiapkan analisis lokal…' :
                ready === 'failed' ? 'Analisis lokal tidak tersedia. Buka ulang LIFE untuk mencoba lagi.' :
                  screen ? 'Pemeriksaan selesai.' : 'Siap diproses secara lokal.'}
        </p>
        {progress && <div className="life-progress" role="progressbar" aria-label="Progres pemeriksaan"
          aria-valuenow={Math.round(progress.percent)}>
          <span style={{ width: progress.percent + '%' }} />
        </div>}
        {error && <p role="alert" className="image-workspace-error">{errorText[error]}</p>}
      </div>
      {screen && <Results result={screen} />}
    </section>
  );
}
