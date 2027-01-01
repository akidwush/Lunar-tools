import { useEffect, useRef, useState } from 'react';
import { ImageZoom, useImagePreview } from '../shared/image-preview';
import type { Metadata } from './engine';
import '../shared/image-workspace.css';

type Props = {
  width: number;
  height: number;
  layers: Metadata[];
  thumbnails: Record<number, Blob>;
  hidden: ReadonlySet<number>;
};

export default function CompositePreview({ width, height, layers, thumbnails, hidden }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const viewport = useImagePreview(true);
  const [images, setImages] = useState(new Map<number, HTMLImageElement>());
  const scale = Math.min(1, 512 / Math.max(width, height));

  useEffect(() => {
    let disposed = false;
    const sources = Object.entries(thumbnails).map(([index, blob]) => ({
      index: Number(index),
      url: URL.createObjectURL(blob),
      image: new Image(),
    }));
    void Promise.all(sources.map(async ({ index, url, image }) => {
      image.src = url;
      try {
        await image.decode();
        return { index, image };
      } catch {
        return null;
      }
    })).then((ready) => {
      if (!disposed) setImages(new Map(ready.flatMap((item) => item ? [[item.index, item.image] as const] : [])));
    });
    return () => {
      disposed = true;
      for (const { url, image } of sources) {
        image.removeAttribute('src');
        URL.revokeObjectURL(url);
      }
    };
  }, [thumbnails]);

  useEffect(() => {
    const stage = canvas.current;
    const context = stage?.getContext('2d');
    if (!stage || !context) return;
    context.clearRect(0, 0, stage.width, stage.height);
    context.imageSmoothingEnabled = false;
    // The list is top-to-bottom. Paint the original stacking order from the bottom.
    for (const layer of [...layers].reverse()) {
      const image = images.get(layer.index);
      if (!image || hidden.has(layer.index)) continue;
      context.globalAlpha = layer.opacity / 255;
      context.drawImage(image, layer.left * scale, layer.top * scale, layer.width * scale, layer.height * scale);
    }
    context.globalAlpha = 1;
  }, [layers, hidden, images, scale]);

  return (
    <section className="image-workspace" aria-label="Kanvas PSD">
      <div className="image-workspace-stage">
        <div className="image-workspace-canvas is-pannable" ref={viewport.viewport} {...viewport.handlers}>
          <canvas
            ref={canvas}
            role="img"
            aria-label="Komposit layer PSD"
            width={Math.max(1, Math.round(width * scale))}
            height={Math.max(1, Math.round(height * scale))}
            style={{ ...viewport.style, width: '100%', height: '100%', objectFit: 'contain', pointerEvents: 'none' }}
          />
        </div>
      </div>
      <ImageZoom preview={viewport} />
      <p className="image-workspace-feedback">Pratinjau mengikuti urutan dan opasitas layer. Efek dan blend mode tidak diterapkan.</p>
    </section>
  );
}
