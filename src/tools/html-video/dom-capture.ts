// Based on Asu HTML Motion Lab's html-frame-capture.js (d7ebeee).
// This function is serialized into the opaque sandbox. Keep its runtime self-contained.
export function installDomCapture(maxPixels: number) {
  const XHTML = 'http://www.w3.org/1999/xhtml';
  const SVG = 'http://www.w3.org/2000/svg';
  const MAX_ELEMENTS = 650;
  const MAX_SNAPSHOT = 3_000_000;
  const imageData = /^data:image\/(?:png|jpeg|webp|gif|svg\+xml)(?:;[^,]*)?,/i;
  const fontData = /^data:(?:font\/|application\/(?:font|x-font|octet-stream))/i;
  const localFragment = /^#[^\s"'<>]+$/;
  const omitted = new Set([
    'script', 'style', 'link', 'template', 'noscript', 'base', 'meta', 'audio', 'source', 'track',
    'animate', 'animatetransform', 'animatemotion', 'set', 'foreignobject',
  ]);
  const forbidden = new Set(['video', 'iframe', 'frame', 'frameset', 'object', 'embed', 'portal']);

  function checkUrls(css: string, allowFont = false) {
    for (const match of css.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/gi)) {
      const url = (match[1] ?? match[2] ?? match[3]).trim();
      if (!localFragment.test(url) && !imageData.test(url) && !(allowFont && fontData.test(url))) {
        throw Error('Gunakan gambar atau font data: yang tertanam di HTML.');
      }
    }
  }

  function styleText(style: CSSStyleDeclaration) {
    const declarations: string[] = [];
    for (let index = 0; index < style.length; index++) {
      const name = style.item(index);
      if (/^(animation|transition)(-|$)/.test(name)) continue;
      const value = style.getPropertyValue(name);
      checkUrls(value);
      declarations.push(name + ':' + value);
    }
    return declarations.join(';') + ';animation:none!important;transition:none!important;';
  }

  function fontRules() {
    const rules: string[] = [];
    for (const sheet of document.styleSheets) {
      for (const rule of sheet.cssRules) {
        if (!(rule instanceof CSSFontFaceRule)) continue;
        const source = rule.style.getPropertyValue('src');
        checkUrls(source, true);
        if (!/url\(\s*['"]?data:/i.test(source) || /\blocal\(/i.test(source)) {
          throw Error('Gunakan font data: di dalam @font-face.');
        }
        rules.push(rule.cssText);
      }
    }
    return rules;
  }

  function animatedSvg(node: Element, copy: Element) {
    if (node.namespaceURI !== SVG) return;
    for (const property of ['x', 'y', 'width', 'height', 'cx', 'cy', 'r', 'rx', 'ry', 'x1', 'y1', 'x2', 'y2']) {
      const value: unknown = Reflect.get(node, property);
      if (value instanceof SVGAnimatedLength && value.animVal.value !== value.baseVal.value) {
        copy.setAttribute(property, String(value.animVal.value));
      }
    }
    const value: unknown = Reflect.get(node, 'transform');
    if (!(value instanceof SVGAnimatedTransformList)) return;
    const transforms = value.animVal;
    if (!transforms.numberOfItems) return;
    let matrix = new DOMMatrix();
    for (let index = 0; index < transforms.numberOfItems; index++) {
      matrix = matrix.multiply(transforms.getItem(index).matrix);
    }
    copy.setAttribute('transform', matrix.toString());
  }

  function safeAttributes(node: Element, copy: Element, addSize: (length: number) => void) {
    for (const attr of Array.from(node.attributes)) {
      const name = attr.localName.toLowerCase();
      if (name === 'style' || name.startsWith('on') || attr.name.startsWith('data-lunar-snapshot') ||
          ['srcset', 'srcdoc', 'action', 'formaction', 'poster', 'ping', 'xmlns'].includes(name)) continue;
      if (name === 'src' || name === 'href') {
        const url = attr.value.trim();
        if (!localFragment.test(url) && !imageData.test(url)) continue;
      }
      addSize(attr.name.length + attr.value.length);
      checkUrls(attr.value);
      if (attr.namespaceURI) copy.setAttributeNS(attr.namespaceURI, attr.name, attr.value);
      else copy.setAttribute(attr.name, attr.value);
    }
  }

  function visibleColor(value: string) {
    return value !== 'transparent' && value !== 'rgba(0, 0, 0, 0)';
  }

  // A full-screen 2D canvas can be drawn directly below its ordered DOM overlays.
  // Chromium may discard PNG images nested in foreignObject before composition.
  function directCanvas(width: number, height: number, canvas2d: WeakSet<HTMLCanvasElement>) {
    const first = document.body.firstElementChild;
    if (!(first instanceof HTMLCanvasElement) || !canvas2d.has(first) || document.querySelectorAll('canvas').length !== 1) return;
    const bounds = first.getBoundingClientRect();
    const style = getComputedStyle(first);
    if (Math.abs(bounds.left) > 0.5 || Math.abs(bounds.top) > 0.5 ||
        Math.abs(bounds.width - width) > 0.5 || Math.abs(bounds.height - height) > 0.5 ||
        style.display === 'none' || style.visibility !== 'visible' || style.opacity !== '1' || style.transform !== 'none' ||
        style.filter !== 'none' || style.mixBlendMode !== 'normal' || style.clipPath !== 'none' ||
        style.maskImage !== 'none' || style.zIndex !== 'auto' || style.backgroundImage !== 'none' ||
        visibleColor(style.backgroundColor) || first.width * first.height > maxPixels ||
        getComputedStyle(document.body).backgroundImage !== 'none' ||
        getComputedStyle(document.documentElement).backgroundImage !== 'none' ||
        Array.from(document.body.children).some((node) => Number(getComputedStyle(node).zIndex) < 0)) return;
    return first;
  }

  const canvas = document.createElement('canvas');
  const decoded = new WeakMap<HTMLImageElement, string>();
  async function snapshot(width: number, height: number, direct: HTMLCanvasElement | undefined) {
    if (document.body.querySelectorAll('*').length >= MAX_ELEMENTS) {
      throw Error('Komposisi HTML melebihi batas 650 elemen.');
    }
    const fonts = fontRules();
    await document.fonts.ready;
    if ([...document.fonts].some((face) => face.status === 'error')) throw Error('Font HTML gagal dimuat.');

    const styles = new Map<string, string[]>();
    let size = 0;
    let index = 0;
    const images: Promise<void>[] = [];
    function addSize(length: number) {
      size += length;
      if (size > MAX_SNAPSHOT) throw Error('Komposisi HTML melebihi batas snapshot 3 MB.');
    }
    function pool(selector: string, computed: CSSStyleDeclaration) {
      const css = styleText(computed);
      const selectors = styles.get(css);
      if (selectors) selectors.push(selector);
      else { addSize(css.length); styles.set(css, [selector]); }
    }
    function copyNode(node: ChildNode, depth: number): Node | undefined {
      if (depth > 128) throw Error('Elemen komposisi HTML bersarang terlalu dalam.');
      if (node.nodeType === Node.TEXT_NODE) {
        const value = node.textContent ?? '';
        addSize(value.length);
        return document.createTextNode(value);
      }
      if (!(node instanceof Element) || (node.namespaceURI !== SVG && node.namespaceURI !== XHTML)) return;
      const tag = node.localName.toLowerCase();
      if (forbidden.has(tag)) throw Error('Media dan frame tertanam tidak didukung.');
      if (omitted.has(tag)) return;

      if (node instanceof HTMLImageElement) {
        const src = node.getAttribute('src')?.trim() ?? '';
        if (!imageData.test(src) || node.hasAttribute('srcset')) throw Error('Gunakan satu sumber gambar data: yang tertanam.');
        if (decoded.get(node) !== src) {
          images.push(node.decode().then(() => { decoded.set(node, src); }, () => {
            throw Error('Gambar HTML tertanam gagal dimuat.');
          }));
        }
      }
      if (tag === 'image' && node.namespaceURI === SVG) {
        const src = node.getAttribute('href') ?? node.getAttribute('xlink:href') ?? '';
        if (!imageData.test(src.trim())) throw Error('Gunakan gambar SVG data: yang tertanam.');
      }

      // Preserve the canvas's layout if its pixels are painted directly.
      const fromCanvas = node instanceof HTMLCanvasElement;
      const copy = document.createElementNS(node.namespaceURI, fromCanvas ? (node === direct ? 'div' : 'img') : node.localName);
      safeAttributes(node, copy, addSize);
      if (fromCanvas && node !== direct && node.width && node.height) {
        if (node.width * node.height > maxPixels) throw Error('Ukuran canvas sumber melebihi 2.073.600 piksel.');
        const data = node.toDataURL('image/png');
        addSize(data.length);
        copy.setAttribute('src', data);
      }

      const selector = '[data-lunar-snapshot="' + index + '"]';
      copy.setAttribute('data-lunar-snapshot', String(index++));
      pool(selector, getComputedStyle(node));
      animatedSvg(node, copy);
      for (const pseudo of ['::before', '::after']) {
        const computed = getComputedStyle(node, pseudo);
        if (computed.content !== 'none' && computed.content !== 'normal' && computed.content !== '') {
          pool(selector + pseudo, computed);
        }
      }
      if (!fromCanvas) {
        for (const child of node.childNodes) {
          const result = copyNode(child, depth + 1);
          if (result) copy.appendChild(result);
        }
      }
      return copy;
    }

    const body = copyNode(document.body, 0);
    if (!body) throw Error('Komposisi HTML kosong.');
    await Promise.all(images);
    const root = document.createElementNS(XHTML, 'div');
    const pageStyle = getComputedStyle(document.documentElement);
    const bodyStyle = getComputedStyle(document.body);
    const background = visibleColor(bodyStyle.backgroundColor) ? bodyStyle.backgroundColor : pageStyle.backgroundColor;
    root.setAttribute('style', 'width:' + width + 'px;height:' + height + 'px;display:flow-root;overflow:hidden;'
      + 'background:' + (direct ? 'transparent' : background) + ';'
      + (direct ? '' : 'background-image:' + pageStyle.backgroundImage + ';'));
    checkUrls(pageStyle.backgroundImage);
    const css = document.createElementNS(XHTML, 'style');
    // For a direct canvas, its background is already painted in the bitmap.
    const bodyBackground = direct ? '[data-lunar-snapshot="0"]{background:transparent!important}' : '';
    css.textContent = [...fonts, ...[...styles].map(([value, selectors]) => selectors.join(',') + '{' + value + '}'),
      bodyBackground].join(String.fromCharCode(10));
    root.append(css, body);
    const xml = new XMLSerializer().serializeToString(root);
    if (xml.length > MAX_SNAPSHOT) throw Error('Komposisi HTML melebihi batas snapshot 3 MB.');
    return { xml, background };
  }

  return async function capture(width: number, height: number, canvas2d: WeakSet<HTMLCanvasElement>) {
    if (width * height > maxPixels) throw Error('Ukuran komposisi HTML terlalu besar.');
    const direct = directCanvas(width, height, canvas2d);
    const { xml, background } = await snapshot(width, height, direct);
    const svg = '<svg xmlns="' + SVG + '" width="' + width + '" height="' + height + '">'
      + '<foreignObject width="100%" height="100%">' + xml + '</foreignObject></svg>';
    // A data SVG keeps the raster origin-clean inside the opaque frame.
    const image = new Image();
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    try {
      await image.decode();
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context) throw Error('Kanvas komposisi tidak tersedia.');
      context.clearRect(0, 0, width, height);
      if (direct) {
        context.fillStyle = background;
        context.fillRect(0, 0, width, height);
        context.drawImage(direct, 0, 0, width, height);
      }
      context.drawImage(image, 0, 0, width, height);
      return await createImageBitmap(canvas);
    } finally {
      image.removeAttribute('src');
    }
  };
}
