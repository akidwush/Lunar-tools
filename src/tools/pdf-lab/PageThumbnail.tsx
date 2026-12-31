import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';

const MAX_SIDE = 320;
const MAX_PAGE_IMAGE_PIXELS = 4_000_000;
const TIMEOUT_MS = 12_000;

type Props = { file: File; page: number; rotation: number };

export default function PageThumbnail({ file, page, rotation }: Props) {
  const [loaded, setLoaded] = useState<{ pdf: PDFDocumentProxy; annotationMode: number }>();
  const [openError, setOpenError] = useState('');
  const [rendered, setRendered] = useState<HTMLCanvasElement>();
  const [renderError, setRenderError] = useState('');
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let task: PDFDocumentLoadingTask | undefined;
    let active = true;
    setOpenError('');
    setLoaded(undefined);
    const stop = () => {
      active = false;
      void task?.destroy().catch(() => {});
    };
    const timeout = setTimeout(() => {
      setOpenError('Pratinjau PDF melewati batas waktu.');
      stop();
    }, TIMEOUT_MS);
    async function open() {
      try {
        const [{ AnnotationMode, GlobalWorkerOptions, getDocument }, { default: workerUrl }] = await Promise.all([
          import('pdfjs-dist'),
          import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
        ]);
        if (!active) return;
        GlobalWorkerOptions.workerSrc = workerUrl;
        const data = new Uint8Array(await file.arrayBuffer());
        if (!active) return;
        task = getDocument({
          data,
          enableXfa: false,
          useWasm: false,
          useWorkerFetch: false,
          stopAtErrors: true,
          maxImageSize: MAX_PAGE_IMAGE_PIXELS,
          canvasMaxAreaInBytes: 16 * 1024 ** 2,
        });
        const pdf = await task.promise;
        if (active) setLoaded({ pdf, annotationMode: AnnotationMode.DISABLE });
      } catch {
        if (active) {
          setOpenError('Pratinjau PDF tidak dapat dibuka.');
          stop();
        }
      } finally {
        clearTimeout(timeout);
      }
    }
    void open();
    return () => { clearTimeout(timeout); stop(); };
  }, [file]);

  useEffect(() => {
    setRendered(undefined);
    setRenderError('');
    if (!loaded) return;
    let task: RenderTask | undefined;
    let active = true;
    const timeout = setTimeout(() => {
      active = false;
      task?.cancel();
      setRenderError('Pratinjau halaman melewati batas waktu.');
    }, TIMEOUT_MS);
    async function render(pdf: PDFDocumentProxy, annotationMode: number) {
      try {
        const selected = await pdf.getPage(page);
        if (!active) return;
        const orientation = (selected.rotate + rotation) % 360;
        const original = selected.getViewport({ scale: 1, rotation: orientation });
        const scale = Math.min(1.5, MAX_SIDE / Math.max(original.width, original.height));
        if (!Number.isFinite(scale) || scale <= 0) throw Error('Dimensi halaman tidak valid.');
        const viewport = selected.getViewport({ scale, rotation: orientation });
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.ceil(viewport.width));
        canvas.height = Math.max(1, Math.ceil(viewport.height));
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', 'Pratinjau halaman ' + page);
        canvas.style.maxWidth = '100%';
        canvas.style.height = 'auto';
        task = selected.render({ canvas, viewport, annotationMode });
        await task.promise;
        if (active) setRendered(canvas);
      } catch {
        if (active) setRenderError('Halaman ini tidak dapat ditampilkan.');
      } finally {
        clearTimeout(timeout);
      }
    }
    void render(loaded.pdf, loaded.annotationMode);
    return () => { clearTimeout(timeout); active = false; task?.cancel(); };
  }, [loaded, page, rotation]);

  useEffect(() => {
    if (!rendered) return;
    stage.current?.append(rendered);
    return () => { rendered.remove(); };
  }, [rendered]);

  const error = openError || renderError;
  return (
    <div style={{ background: 'var(--canvas)', borderRadius: 'var(--launch-control-radius)', padding: 10 }}>
      {!rendered && <p role="status">{error || 'Membuat pratinjau halaman…'}</p>}
      <div ref={stage} style={{ display: 'grid', placeItems: 'center' }} />
    </div>
  );
}
