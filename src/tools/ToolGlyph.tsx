import { isImplementedTool, type ToolId } from '../../server/tools/manifest';

// Geometry shares the launcher's stroke, viewBox and foreground color.
const paths: Partial<Record<ToolId, string>> = {
  'prompt-studio': 'M13 3H5v18h14v-7M8 8h3m-3 4h2m-2 4h7m-3-4 1-4 6-6 3 3-6 6z',
  'crypto-market': 'M6 3v3m0 8v7M3 6h6v8H3zm9-4v8m0 7v5m-3-12h6v7H9zm9-8v3m0 6v5m-3-11h6v6h-6z',
  'qr-generator': 'M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM13 13h3v3h-3zM20 13v3m-7 4h3m3-1h2v2',
  'image-to-png': 'M3 7V4h12l6 6v10H3V7m12-3v6h6M4 18l5-6 5 5 2-2 4 4M7 8h.5',
  morse: 'M3 7h.5M7 7h10m3.5 0h.5M3 12h6m3 0h.5M16 12h5M3 17h.5M7 17h.5M11 17h.5M15 17h6',
  'password-generator': 'M4 8v8m-3-6 6 4m-6 0 6-4m5-2v8m-3-6 6 4m-6 0 6-4m5-2v8m-3-6 6 4m-6 0 6-4',
  'placeholder-studio': 'M3 4h18v16H3zM3 4l18 16M3 20 21 4',
  'pdf-lab': 'M6 4V2h10l4 4v12h-3M16 2v4h4M3 6h10l3 3v13H3zM6 13h7m-7 4h4',
  'anime-layer-splitter': 'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  'remove-bg-editor': 'M3 9V4h6m6 0h6v5M3 15v5h5m8 0h5M8 14l9-9 5 5-10 10H9l-4-4 3-2m1-1 5 5',
  'remove-bg': 'M3 8V4h4m10 0h4v4M3 16v4h4m10 0h4v-4M7 16l2-6 3-2 4 3 1 5-5 2z',
  'svg-to-alight-xml': 'M7 2h8l4 4v16H5V2h2m8 0v5h4M10 11l-2 2 2 2m4-4 2 2-2 2',
  'text-to-pdf': 'M5 2h10l5 5v15H5zM15 2v5h5M9 12v-2h7v2m-3.5-2v8m-2 0h4',
  'quote-generator': 'M8 6H5L3 11v6h6v-6H6m12-5h-3l-2 5v6h6v-6h-3',
  'text-to-vector': 'M3 6V4h12v2M9 4v13m-3 0h6m2-4 5-4 3 6-5 6z',
  'winrate-calculator': 'M5 19 19 5M9 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0zm10 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',
  'smart-cutout': 'M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5M8 16l2-6 5-3 2 6-5 4z',
  'avatar-studio': 'M3 7V4h18v16H3V7m5 9c0-2 2-3 4-3s4 1 4 3m-2-7a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',
  'motion-2d': 'M12 5v5m0 0-5 2-3-3m8 1 5 2 3-3m-8 1v5m0 0-4 5m4-5 4 5M12 2a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3z',
  'virus-scan': 'M4 8V3h6m4 0h6v5M4 16v5h6m4 0h6v-5M3 12h18M8 8h4m-4 8h8',
  'space-explorer': 'M6 12a6 6 0 1 0 12 0 6 6 0 0 0-12 0zm-2 5c-2-2 1-6 6-9s11-4 12-2-2 6-7 9-10 4-11 2z',
  bmkg: 'M2 14h5l2-6 4 12 3-9 2 3h4M4 9a8.5 8.5 0 0 1 16 0',
};
export default function ToolGlyph({ id, name }: { id: string; name: string }) {
  const glyph = isImplementedTool(id) ? paths[id] : undefined;
  return glyph ? (
    <path d={glyph} />
  ) : (
    <text x="12" y="16" textAnchor="middle" fontSize="12" fill="currentColor" stroke="none">
      {name.slice(0, 2).toUpperCase()}
    </text>
  );
}
