import {
  PDFDocument,
  StandardFonts,
  degrees,
  rgb,
  PDFTextField,
  PDFCheckBox,
  PDFDropdown,
  PDFRadioGroup,
  PDFOptionList,
} from 'pdf-lib';
export type Options = {
  filename: string;
  order?: number[];
  deleted?: number[];
  rotations?: Record<number, number>;
  margin?: number;
  pageSize?: string;
  groups?: number[][];
  targets?: number[];
  targetAll?: boolean;
  text?: string;
  size?: number;
  angle?: number;
  opacity?: number;
  x?: number;
  y?: number;
  clear?: boolean;
  title?: string;
  author?: string;
  subject?: string;
  keywords?: string;
  values?: Record<string, string | boolean>;
  flatten?: boolean;
};
export type Input = { mime: string; bytes: ArrayBuffer };
export type Output = { name: string; bytes: ArrayBuffer };
export type Job = { id: number; mode: string; files: Input[]; options: Options };
export type Field = { name: string; value: string | boolean; choices?: string[] };
export async function inspect(bytes: ArrayBuffer) {
  const pdf = await PDFDocument.load(bytes);
  const fields: Field[] = [];
  for (const f of pdf.getForm().getFields()) {
    const name = f.getName();
    if (f instanceof PDFTextField) fields.push({ name, value: f.getText() || '' });
    if (f instanceof PDFCheckBox) fields.push({ name, value: f.isChecked() });
    if (f instanceof PDFRadioGroup)
      fields.push({ name, value: f.getSelected() || '', choices: f.getOptions() });
    if (f instanceof PDFDropdown || f instanceof PDFOptionList)
      fields.push({ name, value: f.getSelected()[0] || '', choices: f.getOptions() });
  }
  return {
    count: pdf.getPageCount(),
    fields,
    title: pdf.getTitle(),
    author: pdf.getAuthor(),
    subject: pdf.getSubject(),
    keywords: pdf.getKeywords(),
  };
}
const indices = (list: number[] | undefined, max: number) => [
  ...new Set(
    (Array.isArray(list) ? list : []).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n < max),
  ),
];
const cleanName = (v: string, f: string) =>
  (
    String(v || '')
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
      .trim() ||
    f ||
    'lunar-pdf'
  ).slice(0, 100);
const buffer = (b: Uint8Array) => Uint8Array.from(b).buffer;
async function saved(doc: PDFDocument, name: string) {
  const bytes = await doc.save({ useObjectStreams: true });
  return { name: cleanName(name, 'lunar-pdf') + '.pdf', bytes: buffer(bytes) };
}
async function organize(src: PDFDocument, opt: Options) {
  const out = await PDFDocument.create(),
    removed = new Set(opt.deleted || []),
    order = (opt.order || []).filter(
      (i) => Number.isInteger(i) && i >= 0 && i < src.getPageCount() && !removed.has(i),
    ),
    pages = await out.copyPages(src, order);
  pages.forEach((p, n) => {
    const extra = Number((opt.rotations && opt.rotations[order[n]]) || 0);
    if (extra) p.setRotation(degrees((Number(p.getRotation().angle || 0) + extra) % 360));
    out.addPage(p);
  });
  return out;
}
export async function run(
  job: Job,
  progress: (id: number, current: number, total: number, label: string) => void = () => {},
) {
  const { id, mode } = job,
    files = job.files || [],
    opt = job.options;
  if (!files.length) throw new Error('File belum dipilih.');
  if (mode === 'merge') {
    const out = await PDFDocument.create();
    for (let i = 0; i < files.length; i++) {
      progress(id, i, files.length, 'Menggabungkan ' + (i + 1) + '/' + files.length);
      const src = await PDFDocument.load(files[i].bytes);
      const pages = await out.copyPages(
        src,
        Array.from({ length: src.getPageCount() }, (_, n) => n),
      );
      pages.forEach((p) => out.addPage(p));
    }
    return [await saved(out, opt.filename || 'lunar-merged')];
  }
  if (mode === 'images') {
    const out = await PDFDocument.create(),
      margin = Math.max(0, Number(opt.margin || 0)) * 2.834645669;
    for (let i = 0; i < files.length; i++) {
      progress(id, i, files.length, 'Menambahkan gambar ' + (i + 1) + '/' + files.length);
      const f = files[i],
        img =
          f.mime === 'image/png'
            ? await out.embedPng(new Uint8Array(f.bytes))
            : await out.embedJpg(new Uint8Array(f.bytes));
      let w = img.width + margin * 2,
        h = img.height + margin * 2;
      if (opt.pageSize === 'a4') {
        w = 595.28;
        h = 841.89;
      }
      const p = out.addPage([w, h]),
        scale = Math.min((w - margin * 2) / img.width, (h - margin * 2) / img.height),
        dw = img.width * scale,
        dh = img.height * scale;
      p.drawImage(img, { x: (w - dw) / 2, y: (h - dh) / 2, width: dw, height: dh });
    }
    return [await saved(out, opt.filename || 'lunar-images')];
  }
  const src = await PDFDocument.load(files[0].bytes),
    count = src.getPageCount();
  if (mode === 'organize') return [await saved(await organize(src, opt), opt.filename || 'lunar-organized')];
  if (mode === 'split') {
    const groups = opt.groups || [],
      out = [];
    if (!groups.length) throw new Error('Rentang halaman kosong.');
    for (let i = 0; i < groups.length; i++) {
      const use = indices(groups[i], count);
      if (!use.length) continue;
      progress(id, i, groups.length, 'Membuat bagian ' + (i + 1));
      const doc = await PDFDocument.create(),
        pages = await doc.copyPages(src, use);
      pages.forEach((p) => doc.addPage(p));
      out.push(await saved(doc, (opt.filename || 'lunar-split') + '-' + String(i + 1).padStart(2, '0')));
    }
    if (!out.length) throw new Error('Tidak ada halaman valid.');
    return out;
  }
  const pages = src.getPages(),
    targets = opt.targetAll ? Array.from({ length: count }, (_, i) => i) : indices(opt.targets, count);
  if (mode === 'watermark') {
    const font = await src.embedFont(StandardFonts.HelveticaBold),
      text = String(opt.text || 'LUNAR').slice(0, 160),
      size = Math.max(8, Math.min(96, Number(opt.size || 34))),
      opacity = Math.max(0.05, Math.min(1, Number(opt.opacity || 0.22))),
      angle = Number(opt.angle || -35);
    for (const i of targets) {
      const p = pages[i],
        box = p.getSize(),
        tw = font.widthOfTextAtSize(text, size);
      p.drawText(text, {
        x: (box.width - tw) / 2,
        y: box.height / 2,
        size,
        font,
        color: rgb(0.35, 0.35, 0.35),
        opacity,
        rotate: degrees(angle),
      });
    }
    return [await saved(src, opt.filename || 'lunar-watermarked')];
  }
  if (mode === 'text') {
    const font = await src.embedFont(StandardFonts.Helvetica),
      text = String(opt.text || '').slice(0, 1000);
    if (!text) throw new Error('Teks kosong.');
    const size = Math.max(6, Math.min(96, Number(opt.size || 18))),
      xp = Math.max(0, Math.min(100, Number(opt.x || 10))) / 100,
      yp = Math.max(0, Math.min(100, Number(opt.y || 10))) / 100;
    for (const i of targets) {
      const p = pages[i],
        box = p.getSize();
      p.drawText(text, {
        x: box.width * xp,
        y: box.height * (1 - yp) - size,
        size,
        font,
        color: rgb(0.08, 0.08, 0.1),
      });
    }
    return [await saved(src, opt.filename || 'lunar-text')];
  }
  if (mode === 'metadata') {
    if (opt.clear) {
      src.setTitle('');
      src.setAuthor('');
      src.setSubject('');
      src.setKeywords([]);
    } else {
      src.setTitle(String(opt.title || '').slice(0, 300));
      src.setAuthor(String(opt.author || '').slice(0, 200));
      src.setSubject(String(opt.subject || '').slice(0, 300));
      src.setKeywords(
        String(opt.keywords || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 40),
      );
    }
    src.setModificationDate(new Date());
    return [await saved(src, opt.filename || 'lunar-metadata')];
  }
  if (mode === 'forms') {
    const form = src.getForm(),
      values = opt.values || {};
    for (const field of form.getFields()) {
      const name = field.getName();
      if (!Object.hasOwn(values, name)) continue;
      const value = values[name];
      try {
        if (field instanceof PDFTextField) field.setText(String(value ?? ''));
        else if (field instanceof PDFCheckBox) {
          value ? field.check() : field.uncheck();
        } else if (
          (field instanceof PDFDropdown ||
            field instanceof PDFRadioGroup ||
            field instanceof PDFOptionList) &&
          value !== ''
        )
          field.select(String(value));
      } catch {
        throw Error('Isian formulir tidak valid.');
      }
    }
    if (opt.flatten) form.flatten();
    return [await saved(src, opt.filename || 'lunar-form')];
  }
  throw new Error('Mode PDF Lab tidak dikenali.');
}
