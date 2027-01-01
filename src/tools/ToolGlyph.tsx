import {
  ALargeSmall, AudioLines, Baseline, Braces, Brush, ChartCandlestick, Clapperboard,
  CloudSun, Compass, ContactRound, Eraser, FileCode, FileImage, Files, FileSearch, FileText, Film,
  ImagePlus, ImageUpscale, KeyRound, Layers, Network, Orbit, PanelsTopLeft, Percent, PersonStanding,
  QrCode, Quote, ScanLine, ScanText, Scissors, Spline, SquarePen, type LucideIcon,
} from 'lucide-react';
import { isImplementedTool, type ToolId } from '../../server/tools/manifest';

const icons = {
  'auto-trace': Spline,
  'image-upscale': ImageUpscale,
  'prompt-studio': SquarePen,
  'crypto-market': ChartCandlestick,
  'qr-generator': QrCode,
  'html-video': Clapperboard,
  'image-to-png': FileImage,
  'ocr-intel': ScanText,
  'ai-image': ImagePlus,
  'ai-video': Clapperboard,
  'document-ai': FileSearch,
  'ai-image-detector': FileImage,
  morse: AudioLines,
  'password-generator': KeyRound,
  'placeholder-studio': PanelsTopLeft,
  'pdf-lab': Files,
  'anime-discover': Compass,
  'anime-layer-splitter': Layers,
  'remove-bg-editor': Brush,
  'remove-bg': Eraser,
  'svg-to-alight-xml': FileCode,
  'text-2d': ALargeSmall,
  'text-to-pdf': FileText,
  'quote-generator': Quote,
  'text-to-vector': Baseline,
  'winrate-calculator': Percent,
  'smart-cutout': Scissors,
  'avatar-studio': ContactRound,
  'motion-2d': PersonStanding,
  'motion-control': Film,
  'virus-scan': ScanLine,
  'web-encryption': Braces,
  'space-explorer': Orbit,
  'ip-asn-intelligence': Network,
  bmkg: CloudSun,
} satisfies Record<ToolId, LucideIcon>;

export default function ToolGlyph({ id }: { id: string }) {
  if (!isImplementedTool(id)) return null;
  // Original, product-specific technical symbols; uniform outline geometry.
  const bespoke = {
    'auto-trace': <><path d="M4 18C4 7 15 4 20 8M4 18h16" /><circle cx="4" cy="18" r="2" fill="currentColor"/><circle cx="20" cy="8" r="2" fill="currentColor"/><path d="M10 5l4 0M12 3v4" /></>,
    'image-upscale': <><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 8v5h5M7 13l5-5M17 16l-5-5M17 12v4h-4"/></>,
    'remove-bg': <><rect x="3" y="3" width="18" height="18" rx="3" strokeDasharray="3 3"/><path d="M7 15l6-7a2 2 0 013 0l3 3a2 2 0 010 3l-5 5H9zM8 14l6 5"/></>,
    'image-to-png': <><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="1.5"/><path d="M4 17l5-5 4 4 3-3 5 5M15 4v5h5"/></>,
    'ai-image-detector': <><path d="M9 20H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4M3 15l5-5 3 3"/><circle cx="14.5" cy="15.5" r="4"/><path d="m17.5 18.5 3 3"/></>,
    'anime-layer-splitter': <><path d="M12 3l9 5-9 5-9-5 9-5zM3 12l9 5 9-5M3 16l9 5 9-5"/><path d="M12 13v8" strokeDasharray="1 3"/></>,
    'motion-2d': <><circle cx="12" cy="5" r="2.5"/><path d="M4 10l4 3 4-4 4 4 4-3M12 9v7m0 0-4 5m4-5 4 5"/><circle cx="4" cy="10" r="1.1" fill="currentColor"/><circle cx="20" cy="10" r="1.1" fill="currentColor"/></>,
    'svg-to-alight-xml': <><path d="M7 3h8l5 5v13H4V3zM15 3v5h5"/><path d="M8 12l-2 2 2 2M16 12l2 2-2 2M13 11l-2 6"/></>,
    'text-to-vector': <><path d="M4 6h16M12 6v12M8 18h8"/><rect x="2" y="4" width="4" height="4" rx="1"/><rect x="18" y="4" width="4" height="4" rx="1"/></>,
  } as const;
  if (id in bespoke) return <svg className="catalog-icon" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" data-tool-icon={id}>{bespoke[id as keyof typeof bespoke]}</svg>;
  const Icon = icons[id];
  return <Icon className="catalog-icon" size={28} strokeWidth={2} aria-hidden="true" data-tool-icon={id} />;
}
