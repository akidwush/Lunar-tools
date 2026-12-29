import { Suspense, useEffect, useState } from 'react';
import { Moon } from 'lucide-react';
import { isImplementedTool } from '../../server/tools/manifest';
import { markToolUsed } from '../platform/library';
import { toolPages } from '../tools/registry';
import { checkTool, type Tool } from './catalog';

const unavailable = {
  TOOL_NOT_FOUND: 'Tool tidak ditemukan.',
  TOOL_ACCESS_DENIED: 'Akses tidak diizinkan untuk akun ini.',
  SITE_MAINTENANCE: 'Website sedang maintenance.',
  TOOL_MAINTENANCE: 'Tool sedang maintenance.',
} as const;
type Reason = keyof typeof unavailable;
type Access =
  | { state: 'checking' | 'authorized' | 'error' }
  | { state: 'unavailable'; reason: Reason };
function checking(label: string) {
  return <div className="access-check" role="status">
    <span className="access-orbit" aria-hidden="true"><Moon size={23} strokeWidth={1.5}/></span>
    <span>{label}</span>
  </div>;
}

export default function ToolPage({ id, tool, maintenanceMessage }: { id: string; tool?: Tool; maintenanceMessage?: string }) {
  const [access, setAccess] = useState<Access>({ state: 'checking' });
  const [attempt, retry] = useState(0);
  const implemented = isImplementedTool(id);
  const Page = implemented ? toolPages[id] : null;
  useEffect(() => {
    const controller = new AbortController();
    void checkTool(id, controller.signal).then(() => {
      if (!controller.signal.aborted) {
        if (implemented) markToolUsed(id);
        setAccess({ state: 'authorized' });
      }
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      const code = error instanceof Error ? error.message : '';
      const reason = (Object.keys(unavailable) as Reason[]).find(key => key === code);
      setAccess(reason ? { state: 'unavailable', reason } : { state: 'error' });
    });
    return () => controller.abort();
  }, [id, implemented, attempt]);

  if (access.state === 'checking') return checking('Memeriksa akses…');
  if (access.state === 'authorized' && Page) {
    return <Suspense fallback={checking('Memuat tool…')}><div className="access-authorized"><Page/></div></Suspense>;
  }
  const reason = access.state === 'unavailable' ? access.reason : null;
  const message = reason === 'SITE_MAINTENANCE' ? maintenanceMessage || unavailable[reason]
    : reason === 'TOOL_MAINTENANCE' ? tool?.maintenance_message || unavailable[reason]
      : reason ? unavailable[reason] : access.state === 'error' ? 'Tidak dapat memeriksa akses.' : 'Tool tidak tersedia.';
  return <section className="route-card vision-glass">
    <p role={access.state === 'error' ? 'alert' : undefined}>{message}</p>
    {access.state === 'error' && <button type="button" className="route-item vision-glass mt-4" onClick={() => {
      setAccess({ state: 'checking' });
      retry(value => value + 1);
    }}>Coba lagi</button>}
    {reason === 'TOOL_ACCESS_DENIED' && implemented && tool?.access_policy !== 'guest' &&
      <a className="route-item vision-glass mt-4" href={'/login?tool=' + encodeURIComponent(id)}>Masuk / ganti akun</a>}
  </section>;
}
