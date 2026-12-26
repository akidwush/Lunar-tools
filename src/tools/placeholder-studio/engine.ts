export const fonts: Record<string, string> = {
  lato: 'Lato,Arial,sans-serif',
  lora: 'Lora,Georgia,serif',
  montserrat: 'Montserrat,Arial,sans-serif',
  'noto-sans': 'Noto Sans,Arial,sans-serif',
  'open-sans': 'Open Sans,Arial,sans-serif',
  oswald: 'Oswald,Arial,sans-serif',
  'playfair-display': 'Playfair Display,Georgia,serif',
  poppins: 'Poppins,Arial,sans-serif',
  'pt-sans': 'PT Sans,Arial,sans-serif',
  raleway: 'Raleway,Arial,sans-serif',
  roboto: 'Roboto,Arial,sans-serif',
  'source-sans-pro': 'Source Sans Pro,Arial,sans-serif',
};
export const presets = Object.freeze([
  Object.freeze({
    id: 'square',
    label: 'Square 1:1',
    width: 1080,
    height: 1080,
    ratio: '1:1',
    group: 'Social',
  }),
  Object.freeze({
    id: 'landscape',
    label: 'Landscape 16:9',
    width: 1280,
    height: 720,
    ratio: '16:9',
    group: 'Social',
  }),
  Object.freeze({
    id: 'portrait',
    label: 'Portrait 4:5',
    width: 1080,
    height: 1350,
    ratio: '4:5',
    group: 'Social',
  }),
  Object.freeze({
    id: 'story',
    label: 'Story 9:16',
    width: 1080,
    height: 1920,
    ratio: '9:16',
    group: 'Social',
  }),
  Object.freeze({ id: 'og', label: 'OG Image', width: 1200, height: 630, ratio: '1.91:1', group: 'Web' }),
  Object.freeze({ id: 'hero', label: 'Hero', width: 1600, height: 900, ratio: '16:9', group: 'Web' }),
  Object.freeze({ id: 'banner', label: 'Banner', width: 1500, height: 500, ratio: '3:1', group: 'Web' }),
  Object.freeze({
    id: 'thumbnail',
    label: 'Thumbnail',
    width: 1280,
    height: 720,
    ratio: '16:9',
    group: 'Web',
  }),
]);
export type Config = {
  width: number;
  height: number;
  align: string;
  autoFit: boolean;
  text: string;
  transparent: boolean;
  background: string;
  textColor: string;
  font: string;
};
function escapeSvg(text: string) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
    .replace(/\r?\n/g, '&#10;');
}
export function localSvg(config: Config) {
  if (![config.width, config.height].every((n) => Number.isInteger(n) && n >= 10 && n <= 4000))
    throw Error('Ukuran harus 10–4000 px.');
  if (
    ![config.background, config.textColor].every((c) => /^#[a-f0-9]{6}$/i.test(c)) ||
    !Object.hasOwn(fonts, config.font)
  )
    throw Error('Warna atau font tidak valid.');

  var width = config.width,
    height = config.height,
    fontSize = config.autoFit
      ? Math.max(16, Math.min(width * 0.11, height * 0.28, 260))
      : Math.max(16, Math.min(width * 0.1, 160)),
    x = config.align === 'left' ? width * 0.08 : config.align === 'right' ? width * 0.92 : width * 0.5,
    anchor = config.align === 'left' ? 'start' : config.align === 'right' ? 'end' : 'middle',
    lines = String(config.text || '')
      .split(/\r?\n/)
      .slice(0, 8),
    lineHeight = Math.round(fontSize * 1.16),
    firstY = height / 2 - ((lines.length - 1) * lineHeight) / 2,
    background = config.transparent
      ? ''
      : '<rect width="100%" height="100%" fill="' + config.background + '"/>';
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    width +
    '" height="' +
    height +
    '" viewBox="0 0 ' +
    width +
    ' ' +
    height +
    '" role="img" aria-label="' +
    escapeSvg(config.text || 'Placeholder') +
    '">' +
    background +
    '<g fill="' +
    config.textColor +
    '" font-family="' +
    fonts[config.font] +
    '" font-size="' +
    fontSize +
    '" font-weight="700" text-anchor="' +
    anchor +
    '">' +
    lines
      .map(function (line, index) {
        return (
          '<text x="' +
          x +
          '" y="' +
          Math.round(firstY + index * lineHeight) +
          '" dominant-baseline="middle">' +
          escapeSvg(line || ' ') +
          '</text>'
        );
      })
      .join('') +
    '</g></svg>'
  );
}
