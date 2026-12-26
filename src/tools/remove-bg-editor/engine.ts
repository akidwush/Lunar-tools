type Rect = { x: number; y: number; right: number; bottom: number };
type Point = { x: number; y: number };
type Entry = { r: Rect; a: Uint8ClampedArray; b: Uint8ClampedArray; previous: number; revision: number };
type Brush = { mode: string; radius: number; hardness: number };
function clamp(v: number, a: number, b: number) {
  return Math.max(a, Math.min(b, Number(v) || 0));
}
export function create(
  width: number,
  height: number,
  source: Uint8ClampedArray,
  result: Uint8ClampedArray,
  budget = 16777216,
) {
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width < 1 ||
    height < 1 ||
    width * height > 3000000 ||
    source.length !== width * height * 4 ||
    result.length !== source.length
  )
    throw Error('Raster editor tidak valid atau terlalu besar.');
  var base = new Uint8ClampedArray(result),
    pixels = new Uint8ClampedArray(result),
    undo: Entry[] = [],
    redo: Entry[] = [],
    before: Uint8ClampedArray | null = null,
    dirty: Rect | null = null,
    last: Point | null = null,
    revision = 0,
    nextRevision = 0;
  budget = clamp(budget || 16777216, 1024, 25165824);
  function rect(x0: number, y0: number, x1: number, y1: number) {
    return {
      x: Math.max(0, Math.floor(x0)),
      y: Math.max(0, Math.floor(y0)),
      right: Math.min(width, Math.ceil(x1)),
      bottom: Math.min(height, Math.ceil(y1)),
    };
  }
  function touch(r: Rect) {
    if (!r || r.right <= r.x || r.bottom <= r.y) return;
    dirty = dirty
      ? {
          x: Math.min(dirty.x, r.x),
          y: Math.min(dirty.y, r.y),
          right: Math.max(dirty.right, r.right),
          bottom: Math.max(dirty.bottom, r.bottom),
        }
      : r;
  }
  function copy(r: Rect, data: Uint8ClampedArray) {
    var w = r.right - r.x,
      h = r.bottom - r.y,
      out = new Uint8ClampedArray(w * h * 4);
    for (var y = 0; y < h; y++)
      out.set(data.subarray(((r.y + y) * width + r.x) * 4, ((r.y + y) * width + r.right) * 4), y * w * 4);
    return out;
  }
  function put(r: Rect, data: Uint8ClampedArray) {
    var w = r.right - r.x;
    for (var y = r.y; y < r.bottom; y++)
      pixels.set(data.subarray((y - r.y) * w * 4, (y - r.y + 1) * w * 4), (y * width + r.x) * 4);
  }
  function patch(r?: Rect) {
    r = r || rect(0, 0, width, height);
    return { x: r.x, y: r.y, width: r.right - r.x, height: r.bottom - r.y, data: copy(r, pixels) };
  }
  function begin() {
    if (before) throw Error('Stroke sebelumnya belum selesai.');
    before = pixels.slice();
    dirty = null;
    last = null;
  }
  function end() {
    if (!before) return;
    var r = dirty;
    if (r) {
      var a = copy(r, before),
        b = copy(r, pixels),
        changed = a.some(function (v, i) {
          return v !== b[i];
        });
      if (changed) {
        var previous = revision;
        revision = ++nextRevision;
        undo.push({ r: r, a: a, b: b, previous: previous, revision: revision });
        redo = [];
        var bytes = undo.reduce(function (n, p) {
          return n + p.a.byteLength + p.b.byteLength;
        }, 0);
        while (undo.length > 1 && (bytes > budget || undo.length > 30)) {
          var old = undo.shift()!;
          bytes -= old.a.byteLength + old.b.byteLength;
        }
      }
    }
    before = null;
    dirty = null;
    last = null;
  }
  function rollback() {
    if (before) {
      pixels.set(before);
      before = null;
      dirty = null;
      last = null;
    }
    return patch();
  }
  function circle(x: number, y: number, radius: number, hardness: number, restore: boolean) {
    radius = clamp(radius, 1, 200);
    hardness = clamp(hardness, 0, 1);
    var r = rect(x - radius, y - radius, x + radius + 1, y + radius + 1);
    touch(r);
    for (var yy = r.y; yy < r.bottom; yy++)
      for (var xx = r.x; xx < r.right; xx++) {
        var distance = Math.hypot(xx - x, yy - y) / radius;
        if (distance > 1) continue;
        var strength =
            hardness >= 1 || distance <= hardness ? 1 : (1 - distance) / Math.max(0.001, 1 - hardness),
          i = (yy * width + xx) * 4;
        if (restore) {
          var old = pixels[i + 3],
            next = Math.round(old + (source[i + 3] - old) * strength);
          if (next > old) {
            pixels[i] = source[i];
            pixels[i + 1] = source[i + 1];
            pixels[i + 2] = source[i + 2];
            pixels[i + 3] = next;
          }
        } else pixels[i + 3] = Math.round(pixels[i + 3] * (1 - strength));
      }
    return r;
  }
  function stroke(points: Point[], options: Brush) {
    if (!before) throw Error('Stroke belum dimulai.');
    var bounds: Rect | null = null,
      radius = clamp(options.radius || 10, 1, 200);
    points.slice(0, 256).forEach(function (p) {
      var x = clamp(p.x, 0, width - 1),
        y = clamp(p.y, 0, height - 1),
        from = last || { x: x, y: y },
        steps = Math.max(1, Math.ceil(Math.hypot(x - from.x, y - from.y) / Math.max(1, radius / 3)));
      for (var n = 1; n <= steps; n++) {
        var r = circle(
          from.x + ((x - from.x) * n) / steps,
          from.y + ((y - from.y) * n) / steps,
          radius,
          options.hardness == null ? 1 : options.hardness,
          options.mode === 'restore',
        );
        bounds = bounds
          ? {
              x: Math.min(bounds.x, r.x),
              y: Math.min(bounds.y, r.y),
              right: Math.max(bounds.right, r.right),
              bottom: Math.max(bounds.bottom, r.bottom),
            }
          : r;
      }
      last = { x: x, y: y };
    });
    return bounds ? patch(bounds) : null;
  }
  function wand(x: number, y: number, tolerance: number) {
    begin();
    var start = Math.floor(clamp(y, 0, height - 1)) * width + Math.floor(clamp(x, 0, width - 1)),
      seed = start * 4;
    if (pixels[seed + 3] < 8) {
      end();
      return null;
    }
    var seen = new Uint8Array(width * height),
      queue = new Uint32Array(width * height),
      head = 0,
      tail = 0,
      t = clamp(tolerance, 0, 100) * 2,
      limit = t * t;
    function push(p: number) {
      if (seen[p]) return;
      seen[p] = 1;
      var i = p * 4,
        dr = source[i] - source[seed],
        dg = source[i + 1] - source[seed + 1],
        db = source[i + 2] - source[seed + 2];
      if (pixels[i + 3] >= 8 && dr * dr + dg * dg + db * db <= limit) queue[tail++] = p;
    }
    push(start);
    var minX = width,
      minY = height,
      maxX = 0,
      maxY = 0;
    while (head < tail) {
      var p = queue[head++],
        px = p % width,
        py = Math.floor(p / width);
      pixels[p * 4 + 3] = 0;
      minX = Math.min(minX, px);
      minY = Math.min(minY, py);
      maxX = Math.max(maxX, px + 1);
      maxY = Math.max(maxY, py + 1);
      if (px) push(p - 1);
      if (px + 1 < width) push(p + 1);
      if (py) push(p - width);
      if (py + 1 < height) push(p + width);
    }
    if (tail) touch(rect(minX, minY, maxX, maxY));
    var r = dirty;
    end();
    return r ? patch(r) : null;
  }
  function refine(radius: number) {
    radius = Math.round(clamp(radius, 0, 3));
    begin();
    if (!radius) {
      end();
      return null;
    }
    var alpha = new Uint8Array(width * height),
      tmp = new Uint8Array(alpha.length);
    for (var i = 0; i < alpha.length; i++) alpha[i] = pixels[i * 4 + 3];
    // Separable minimum filter: tighten alpha only, never synthesize foreground.
    for (var y = 0; y < height; y++)
      for (var x = 0; x < width; x++) {
        var a = 255;
        for (var dx = -radius; dx <= radius; dx++)
          a = Math.min(a, alpha[y * width + Math.max(0, Math.min(width - 1, x + dx))]);
        tmp[y * width + x] = a;
      }
    for (var yy = 0; yy < height; yy++)
      for (var xx = 0; xx < width; xx++) {
        var v = 255;
        for (var dy = -radius; dy <= radius; dy++)
          v = Math.min(v, tmp[Math.max(0, Math.min(height - 1, yy + dy)) * width + xx]);
        pixels[(yy * width + xx) * 4 + 3] = v <= 8 ? 0 : v;
      }
    touch(rect(0, 0, width, height));
    end();
    return patch();
  }
  function step(from: Entry[], to: Entry[], key: 'a' | 'b') {
    if (before) throw Error('Selesaikan stroke sebelum undo/redo.');
    var item = from.pop();
    if (!item) return null;
    put(item.r, item[key]);
    revision = key === 'a' ? item.previous : item.revision;
    to.push(item);
    return patch(item.r);
  }
  function reset() {
    pixels.set(base);
    undo = [];
    redo = [];
    before = null;
    dirty = null;
    last = null;
    revision = 0;
    return patch();
  }
  return {
    begin: begin,
    stroke: stroke,
    end: end,
    rollback: rollback,
    wand: wand,
    refine: refine,
    undo: function () {
      return step(undo, redo, 'a');
    },
    redo: function () {
      return step(redo, undo, 'b');
    },
    reset: reset,
    patch: patch,
    history: function () {
      return {
        undo: undo.length,
        redo: redo.length,
        modified: revision !== 0,
        bytes: undo.concat(redo).reduce(function (n, p) {
          return n + p.a.byteLength + p.b.byteLength;
        }, 0),
      };
    },
  };
}
