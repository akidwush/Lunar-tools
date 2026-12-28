import { useState, useEffect, type ReactNode } from 'react';
import './local.css';
import {markDownload} from '../../platform/library';

export function Studio({ children, title }: { children: ReactNode; title: string }) {
  return (
    <section className="local-tool route-card vision-glass">
      <h2 className="sr-only">{title}</h2>
      {children}
    </section>
  );
}
export function useUrl(blob?: Blob) {
  const [url, set] = useState('');
  useEffect(() => {
    if (!blob) {
      set('');
      return;
    }
    const value = URL.createObjectURL(blob);
    set(value);
    return () => URL.revokeObjectURL(value);
  }, [blob]);
  return blob ? url : '';
}
export function Copy({ value }: { value: string }) {
  const [status, set] = useState('');
  useEffect(() => set(''), [value]);
  return (
    <button
      type="button"
      disabled={!value}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          set('Tersalin');
        } catch {
          set('Gagal menyalin');
        }
      }}
    >
      {status || 'Salin'}
    </button>
  );
}
export function save(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  markDownload(name);
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
