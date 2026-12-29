import {
  ALargeSmall, AudioLines, Baseline, Braces, Brush, ChartCandlestick, Clapperboard,
  CloudSun, ContactRound, Eraser, FileCode, FileImage, Files, FileText, Film,
  ImageUpscale, KeyRound, Layers, Orbit, PanelsTopLeft, Percent, PersonStanding,
  QrCode, Quote, ScanLine, Scissors, Spline, SquarePen, type LucideIcon,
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
  morse: AudioLines,
  'password-generator': KeyRound,
  'placeholder-studio': PanelsTopLeft,
  'pdf-lab': Files,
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
  bmkg: CloudSun,
} satisfies Record<ToolId, LucideIcon>;

export default function ToolGlyph({ id }: { id: string }) {
  if (!isImplementedTool(id)) return null;
  const Icon = icons[id];
  return <Icon className="catalog-icon" size={22} strokeWidth={1.75} aria-hidden="true" data-tool-icon={id} />;
}
