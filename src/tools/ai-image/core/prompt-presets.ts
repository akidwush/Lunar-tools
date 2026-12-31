export const MAX_PROMPT = 2000;
export const styles = [
  ['Realistic', 'photorealistic, natural lighting, realistic textures'],
  ['Anime', 'anime illustration, expressive character design, clean linework'],
  ['Illustration', 'editorial illustration, polished composition'],
  ['3D', 'stylized 3D render, soft studio lighting, detailed materials'],
  ['Poster', 'poster composition, strong focal point, readable typography space'],
  ['Cinematic', 'cinematic lighting, dramatic depth, film still composition'],
  ['Minimal', 'minimal composition, clean shapes, restrained color palette'],
  ['Pixel Art', 'pixel art, crisp edges, limited color palette'],
  ['Vector Art', 'clean vector artwork, precise shapes, scalable graphic style'],
  ['Manga', 'detailed manga illustration, expressive ink linework'],
  ['Product Photo', 'premium product photography, controlled studio lighting'],
] as const;
export const ideas = [
  'Kota terapung di atas awan saat matahari terbit, detail sinematik',
  'Kucing astronot di bulan dengan bumi di kejauhan, ilustrasi hangat',
  'Poster kedai kopi futuristik dengan ruang teks yang jelas',
  'Pemandangan desa Indonesia setelah hujan, cahaya sore realistis',
];
export function withStyle(prompt: string, style: string) {
  const clean = prompt.trim();
  if (!style || clean.toLowerCase().includes(style.toLowerCase())) return clean;
  return [clean.replace(/[,\.\s]+$/, ''), style].filter(Boolean).join(', ');
}
export function variationPrompt(prompt: string) {
  const instruction = 'Buat variasi kreatif yang mempertahankan subjek utama gambar referensi.';
  return prompt ? instruction + '\n' + prompt.slice(0, MAX_PROMPT - instruction.length - 1) : instruction;
}
