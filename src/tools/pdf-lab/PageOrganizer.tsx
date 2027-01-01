import { LunarSelect, LunarOption } from '../../components/LunarSelect';
import { useMemo, useState } from 'react';
import { ranges } from './ranges';

import PageThumbnail from './PageThumbnail';
const MAX_PREVIEW_BYTES = 20 * 1024 ** 2;

function formatOrder(order: number[]) {
  const segments: string[] = [];
  for (let i = 0; i < order.length; i++) {
    const start = order[i] + 1;
    let end = start;
    while (order[i + 1] === end) {
      i += 1;
      end += 1;
    }
    segments.push(start === end ? String(start) : start + '-' + end);
  }
  return segments.join(',');
}

export default function PageOrganizer({ count, file, invalidate }: { count: number; file: File; invalidate: () => void }) {
  const initialOrder = '1-' + count;
  const [pages, setPages] = useState(initialOrder);
  const [page, setPage] = useState('1');
  const [showPreview, setShowPreview] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [rotations, setRotations] = useState<Record<number, number>>({});
  const order = useMemo(() => Array.from(new Set(ranges(pages, count).flat())), [pages, count]);
  const index = Number(page) - 1;
  const validPage = Number.isInteger(index) && index >= 0 && index < count;
  const position = order.indexOf(index);
  const pageRotation = (rotation + (rotations[index] ?? 0)) % 360;

  function changeOrder(next: number[]) {
    setPages(formatOrder(next));
    invalidate();
  }

  function move(delta: -1 | 1) {
    const destination = position + delta;
    if (position < 0 || destination < 0 || destination >= order.length) return;
    const next = [...order];
    [next[position], next[destination]] = [next[destination], next[position]];
    changeOrder(next);
  }

  function rotate() {
    setRotations((current) => ({ ...current, [index]: ((current[index] ?? 0) + 90) % 360 }));
    invalidate();
  }

  function reset() {
    setPages(initialOrder);
    setPage('1');
    setRotation(0);
    setRotations({});
    invalidate();
  }

  return (
    <fieldset aria-label="Susunan halaman">
      <label>
        Urutan halaman (3,1,2)
        <input name="pages" maxLength={500} value={pages} onChange={(event) => setPages(event.target.value)} />
      </label>
      <label>
        Rotasi semua
        <LunarSelect name="rotation" value={rotation} onValueChange={selectedValue => setRotation(Number(selectedValue))}>
          {[0, 90, 180, 270].map((angle) => <LunarOption key={angle} value={angle}>{angle}°</LunarOption>)}
        </LunarSelect>
      </label>
      <label>
        Nomor halaman
        <input inputMode="numeric" maxLength={String(count).length} value={page} onChange={(event) => {
          event.stopPropagation();
          setPage(event.target.value);
        }} />
      </label>
      <p aria-live="polite">
        {validPage && (position < 0
          ? 'Halaman ' + page + ' di luar susunan'
          : 'Halaman ' + page + ' · posisi ' + (position + 1) + ' / ' + order.length + ' · rotasi tambahan ' +
              pageRotation + '°')}
      </p>
      {file.size <= MAX_PREVIEW_BYTES ? (
        <>
          <button type="button" className="tool-quiet" aria-expanded={showPreview}
            disabled={!validPage && !showPreview} onClick={() => setShowPreview((current) => !current)}>
            {showPreview ? 'Tutup pratinjau' : 'Lihat pratinjau'}
          </button>
          {showPreview && validPage && (
            <PageThumbnail file={file} page={index + 1} rotation={pageRotation} />
          )}
        </>
      ) : <p>Pratinjau tersedia untuk PDF hingga 20 MiB.</p>}
      <div className="pair">
        <button type="button" disabled={position <= 0} onClick={() => move(-1)}>Naik satu posisi</button>
        <button type="button" disabled={position < 0 || position === order.length - 1} onClick={() => move(1)}>
          Turun satu posisi
        </button>
        <button type="button" disabled={position < 0} onClick={rotate}>Putar halaman 90°</button>
        <button type="button" disabled={!validPage || (position >= 0 && order.length === 1)} onClick={() =>
          changeOrder(position < 0 ? [...order, index] : order.filter((value) => value !== index))}>
          {position < 0 ? 'Pulihkan halaman' : 'Keluarkan halaman'}
        </button>
      </div>
      <button type="button" onClick={reset}>Reset susunan</button>
      {Object.entries(rotations).map(([number, angle]) => (
        <input key={number} type="hidden" name={'page-rotation-' + number} value={angle} />
      ))}
    </fieldset>
  );
}
