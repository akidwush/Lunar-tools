// Palette stops and color assignments from Asu's flat-text engine (d7ebeee).
export const palettes = [
  { name: 'Original Orange', colors: ['#FFFFFF', '#FEA800', '#FF9300', '#FF8C00', '#AC2D2A'] },
  { name: 'Cream Forest', colors: ['#FFF6DE', '#E9D8A6', '#94A77B', '#5B7755', '#253B35'] },
  { name: 'Neon Candy', colors: ['#FFF3A3', '#FF6F91', '#FF2D75', '#B725D9', '#5D22A8'] },
  { name: 'Ocean Lime', colors: ['#D9FF64', '#4CC9F0', '#00A6FB', '#F72585', '#F35B04'] },
  { name: 'Blue Night', colors: ['#EDEDED', '#7FB3FF', '#3066BE', '#1B2A6B', '#090B3D'] },
  { name: 'Mocha Gold', colors: ['#FFF3D1', '#F5D66B', '#C9792B', '#6E3218', '#1B1008'] },
  { name: 'Teal Peach', colors: ['#FFE6D5', '#74D3C6', '#0E8B85', '#FFB86B', '#B4462D'] },
  { name: 'Ruby Cream', colors: ['#FFF1DB', '#FFD166', '#EF476F', '#A40043', '#5F0F2F'] },
  { name: 'Mint Slate', colors: ['#EAF8EA', '#BEE3DB', '#89B0AE', '#555B6E', '#1F2933'] },
  { name: 'Purple Pop', colors: ['#F6EEFF', '#9B8CFF', '#6C63FF', '#7B2DCC', '#3C096C'] },
  { name: 'Cyber Mango', colors: ['#F8FFF4', '#F7FF00', '#FFB000', '#FF4D00', '#151515'] },
  { name: 'Ice Neon', colors: ['#F7FFFF', '#9BE7FF', '#29B6F6', '#006DCC', '#001B44'] },
  { name: 'Rose Shadow', colors: ['#FFF7F8', '#FFB3C6', '#FF4D6D', '#C9184A', '#590D22'] },
  { name: 'Lemon Ink', colors: ['#FFFFF0', '#F8F32B', '#F7B801', '#30343F', '#0B090A'] },
  { name: 'Aqua Lava', colors: ['#EFFFFD', '#00F5D4', '#00BBF9', '#F15BB5', '#FEE440'] },
  { name: 'Royal Copper', colors: ['#F8F4FF', '#B8B8FF', '#5A4FCF', '#C77D3A', '#4A1F0E'] },
  { name: 'Green Toxic', colors: ['#F7FFE5', '#CCFF33', '#70E000', '#38B000', '#004B23'] },
  { name: 'Sunset Grape', colors: ['#FFF3E0', '#FFB703', '#FB8500', '#8338EC', '#3A0CA3'] },
  { name: 'Cloud Steel', colors: ['#F8FAFC', '#CBD5E1', '#94A3B8', '#475569', '#0F172A'] },
  { name: 'Candy Flame', colors: ['#FFF5F7', '#FF8FAB', '#FB2576', '#FF7B00', '#7B2CBF'] },
  { name: 'Dark Ember', colors: ['#FFF1D6', '#FF6A00', '#B83200', '#3A0C00', '#090403'] },
  { name: 'Black Fire', colors: ['#FFEAD0', '#FF3D00', '#9D0208', '#370617', '#050505'] },
  { name: 'Smoke Flame', colors: ['#F8F2E8', '#FF9F1C', '#C1121F', '#3D1F1F', '#111111'] },
  { name: 'Ice Crystal', colors: ['#FFFFFF', '#CFFFFF', '#7FDBFF', '#2D9CDB', '#063B63'] },
  { name: 'Deep Ice', colors: ['#F0FDFF', '#9AE6FF', '#38BDF8', '#2563EB', '#0B1026'] },
  { name: 'Frozen Mint', colors: ['#F8FFFF', '#B8FFF9', '#64DFDF', '#5390D9', '#102A43'] },
  { name: 'Pink Pop', colors: ['#FFF0F8', '#FF9AD5', '#FF4FB3', '#D1008F', '#4A0033'] },
  { name: 'Pink Velvet', colors: ['#FFF5FA', '#F7A8C7', '#E84A8A', '#8A0F4D', '#2B0618'] },
  { name: 'Blue Orange Legend', colors: ['#FFF7E8', '#FF9F1C', '#FF6B00', '#0077FF', '#001F54'] },
  { name: 'Legend Night', colors: ['#F8FAFF', '#00A3FF', '#0057FF', '#FF7A00', '#141414'] },
] as const;
export const colorModes = {
  single: 'Satu warna',
  gradient: 'Gradasi',
  mirror: 'Simetris',
  repeat: 'Berulang',
} as const;

export type TextColors = {
  colorMode: keyof typeof colorModes;
  color: string;
  palette: number;
  repeatEvery: number;
};

function interpolate(from: string, to: string, fraction: number) {
  const left = parseInt(from.slice(1), 16), right = parseInt(to.slice(1), 16);
  const channels = [16, 8, 0].map((shift) => {
    const start = (left >> shift) & 255, end = (right >> shift) & 255;
    return Math.round(start + (end - start) * fraction).toString(16).padStart(2, '0');
  });
  return '#' + channels.join('').toUpperCase();
}

export function layerColor(settings: TextColors, index: number, count: number) {
  if (settings.colorMode === 'single') return settings.color;
  const { colors } = palettes[settings.palette] ?? palettes[0];
  if (settings.colorMode === 'repeat') {
    return colors[Math.floor(index / Math.max(1, settings.repeatEvery)) % colors.length];
  }
  const position = count > 1 ? index / (count - 1) : 0;
  const mapped = settings.colorMode === 'mirror' ? 2 * Math.min(position, 1 - position) : position;
  const stop = mapped * (colors.length - 1);
  const first = Math.min(colors.length - 2, Math.floor(stop));
  return interpolate(colors[first], colors[first + 1], stop - first);
}
