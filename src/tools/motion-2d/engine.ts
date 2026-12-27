import type { Affine, Binding, Box, Eye, Layer, Point, Project, Rig, Role } from './types.ts';
import type { Options } from './simple.ts';
import type { Mesh } from './mesh.ts';
type Motion = ReturnType<typeof resolveMoves>;
type Cache = ReturnType<typeof bake>;
type Item = {
  geometryKey: string | null; physics: string | null; depth: number; cfg: Binding;
  layer: Layer; mesh: Mesh; buffers: WebGLBuffer[]; eye?: Eye;
  kind: ReturnType<typeof eyeKind> | null; tex: WebGLTexture;
  caches: Cache[]; mask?: Item;
};
function requireResource<T>(value: T | null): T {
  if (!value) throw Error('WebGL tidak dapat mengalokasikan sumber daya.');
  return value;
}

import { resolveMoves, visibleMoves } from './simple.ts';
import { fabricPose } from './cloth.ts';
import { localPose } from './articulation.ts';
export * from './core.ts';
import { breathing, blinkAt, expressionPose, poseRig, headTurnAt } from './core.ts';
import { autoRig, brow, eyeKind, eyeParts, hair, clamp } from './rig.ts';
import { meshFor, constrain, lashContour } from './mesh.ts';
import { bake, physicsKey, lookup, defaults, anchorMotion } from './physics.ts';

const VS = `attribute vec2 aUV,aPos;
uniform vec2 uCanvas;
varying highp vec2 vUV;
void main(){
 vUV=aUV;
 vec2 p=2.*aPos/uCanvas-1.;
 gl_Position=vec4(p.x,-p.y,0.,1.);
}`;
const FS = `precision highp float;
varying vec2 vUV;
uniform vec4 uBox,uEye,uWhite;
uniform vec2 uGaze;
uniform vec3 uLids;
uniform sampler2D uTexture,uMask;
uniform float uOpacity,uOpen,uKind;
void main(){
 vec2 point=uBox.xy+vUV*uBox.zw;
 vec2 uv=vUV;
 vec4 color=texture2D(uTexture,uv);
 if(uKind>0.5){
  vec2 q=(point-uEye.xy)/uEye.zw;
  float arc=max(0.,1.-4.*q.x*q.x);
  float line=uLids.z*q.x;
  float seam=line+.14*arc;
  float upper=mix(seam,line+uLids.x*(.66+.34*arc),uOpen);
  float lower=mix(seam,line+uLids.y*(.72+.28*arc),uOpen);
  float edge=min(q.y-upper,lower-q.y);
  float aa=clamp(.5/uEye.w,.008,.09);
  float mask=smoothstep(-aa,aa,edge)*smoothstep(.15,.34,uOpen);
  if(uKind==4.){
   // A single lash texture can contain two separate outlines. As the lid
   // descends keep the source upper edge and fade the lower outline.
   float lowerLash=smoothstep(-.18,.10,q.y-line);
   color*=1.-lowerLash*(1.-smoothstep(.36,1.,uOpen));
  }else{
   color*=mix(mask,1.,smoothstep(.80,1.,uOpen));
  }
  if(uKind==2. && uWhite.z>0. && length(uGaze)>0.){
   vec2 white=(point-uWhite.xy)/uWhite.zw;
   color*=texture2D(uMask,white).a*step(max(abs(white.x-.5),abs(white.y-.5)),.5);
  }
  // Reuse a strip of the original upper contour for flattened eye artwork.
  if(uKind==3. && uOpen<1.){
   float d=q.y-upper;
   if(d>=-.045 && d<.07){
    vec2 lidUV=vec2(vUV.x,(uEye.y+(-.5+.17*(1.-arc)+d+.045)*uEye.w-uBox.y)/uBox.w);
    color=mix(color,texture2D(uTexture,lidUV),1.-smoothstep(.45,1.,uOpen));
   }
  }
 }
 gl_FragColor=color*uOpacity;
}`;
function program(gl: WebGLRenderingContext) {
  function shader(type: number, src: string) {
    const s = requireResource(gl.createShader(type));
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s) ?? 'Shader WebGL gagal.');
    return s;
  }
  const v = shader(gl.VERTEX_SHADER, VS),
    f = shader(gl.FRAGMENT_SHADER, FS),
    p = requireResource(gl.createProgram());
  gl.attachShader(p, v);
  gl.attachShader(p, f);
  gl.linkProgram(p);
  gl.deleteShader(v);
  gl.deleteShader(f);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p) ?? 'Program WebGL gagal.');
  return p;
}
const identity: Affine = [1, 0, 0, 1, 0, 0];
const kinds = { lid: 4, white: 1, iris: 2, combined: 3 };
const defaultOptions: Options = {
  ...defaults,
  turn: 0,
  pitch: 0,
  cloth: 1,
  arms: 1,
  accessories: 1,
  rest: false,
  transparent: false,
  expression: 'neutral',
  intensity: 1,
  blink: true,
  blinkSpeed: 1,
  interval: 5,
  gazeX: 0,
  gazeY: 0,
  tracking: false,
  mouth: false,
  background: [0.93, 0.95, 0.94],
};

// Orthographic yaw/pitch of layered planes in head-local coordinates.
// Eye white, lashes, irises, brows and mouth share a single plane. Keep
// the rear plane shallow to avoid exposing missing paint behind the neck.
export function headPlane(role: Role, isBrow = false) {
  if (isBrow || ['eye', 'mouth'].includes(role)) return 0.36;
  if (role === 'face') return 0.08;
  if (role === 'frontHair' || role === 'headwear') return 0.22;
  if (role === 'backHair') return -0.08;
  if (role === 'ear' || role === 'earring') return -0.14;
  return 0;
}

export function headProjection(q: number, o: Pick<Options, 'turn' | 'pitch'>, face: Box) {
  if (!o.turn && !o.pitch) return null;
  const [yaw, pitch] = headTurnAt(q);
  const h = yaw * clamp(o.turn ?? 0, 0, 2),
    v = pitch * clamp(o.pitch ?? 0, 0, 2);
  return { sx: Math.cos(h), sy: Math.cos(v), dx: Math.sin(h) * face.w, dy: Math.sin(v) * face.h };
}

function deform(item: Item, bones: Affine[], rig: Rig, p: number, motion: Motion, expr: ReturnType<typeof expressionPose>, open: number, projection: ReturnType<typeof headProjection>) {
  const o = motion.pose;
  const { cfg, mesh, layer, eye, kind, caches } = item,
    { rest, pos, weights, skin, join } = mesh;
  const transforms = mesh.local && localPose(cfg, p, o);
  const m = bones[cfg.bind] || identity,
    b = layer.box;
  const lift = breathing(p),
    shoulder = breathing(p - 0.14),
    shoulderRoll = Math.sin(p - 0.55) * o.motion;
  const cloth = mesh.fabric && fabricPose(cfg, layer, p, motion.fabric);
  const isBrow = brow(layer),
    amount = cfg.influence;
  // Rotate a layer about its edited pivot, preserving the common bind transform by default.
  const offsetX = cfg.pivot.x - b.x - b.w * 0.5,
    offsetY = cfg.pivot.y - b.y - b.h * (hair(cfg.role) ? 0.12 : 0.5);
  const pivotX = (1 - m[0]) * offsetX - m[2] * offsetY,
    pivotY = (1 - m[3]) * offsetY - m[1] * offsetX;
  for (let i = 0; i < rest.length; i += 2) {
    const X = rest[i],
      Y = rest[i + 1];
    let x = X,
      y = Y;
    const attachment = join?.[i / 2] ?? 0;
    const useSkin = skin.length && (!join || attachment);
    const freedom = (mesh.shoulderFreedom?.[i / 2] ?? 1) * (1 - attachment);
    let tracked = 0;
    if (transforms) {
      const start = (i / 2) * transforms.length;
      for (let j = 0; j < transforms.length; j++) {
        const t = transforms[j],
          w = (mesh.local?.[start + j] ?? 0) * (useSkin ? 1 : amount) * freedom;
        if (cfg.targets?.[Math.floor(j / 3)]) tracked += (mesh.local?.[start + j] ?? 0);
        x += w * ((t[0] - 1) * X + t[2] * Y + t[4]);
        y += w * (t[1] * X + (t[3] - 1) * Y + t[5]);
      }
    }
    if (weights.length && !motion.holdHair) {
      const stride = 4 * caches.length,
        start = (i / 2) * stride;
      for (let w = start; w < start + stride; w += 4) {
        const a = caches[weights[w]].sample,
          k = weights[w + 1];
        x += amount * (a[k] * weights[w + 2] + a[k + 2] * weights[w + 3]);
        y += amount * (a[k + 1] * weights[w + 2] + a[k + 3] * weights[w + 3]);
      }
    }
    if (eye) {
      x += eye.dx;
      y += eye.dy;
      if (kind === 'lid' && eye.enabled) {
        const u = (X - eye.x) / eye.w,
          arc = Math.max(0, 1 - 4 * u * u);
        const target = eye.y + eye.h * (eye.tilt * u + 0.14 * arc);

        // Preserve lash thickness on small full-body eyes. Compressing both
        // outlines to subpixel height makes details disappear intermittently.
        const contour = (mesh.lash?.[i / 2] ?? Y) + eye.h * (eye.top + 0.5);
        y += (1 - open) * amount * (target - contour + 0.22 * (contour - Y));
      }
    }
    if (cfg.role === 'mouth') {
      const speech =
        o.lips === 'speak'
          ? 0.27 * Math.sin(p * 5) + 0.12 * Math.sin(p * 8)
          : o.mouth
            ? 0.09 * Math.sin(p * 3)
            : 0;
      y += (Y - cfg.pivot.y) * (expr.mouth * o.intensity + speech) * amount;
      if (o.lips === 'smile') {
        const u = (X - b.x) / b.w - 0.5;
        const smile = (1 - Math.cos(p)) * 0.5 * amount;
        y -= u * u * b.h * 0.98 * smile;
        x += u * b.w * 0.1 * smile;
      }
    }
    if (projection && item.depth) {
      const { face } = rig;
      const weight = amount * (mesh.headFalloff?.[i / 2] ?? 1);
      x += weight * ((X - face.x) * (projection.sx - 1) + item.depth * projection.dx);
      y += weight * ((Y - face.y) * (projection.sy - 1) + item.depth * projection.dy);
    }
    if (isBrow) y += rig.face.h * expr.brow * 0.32 * o.intensity * amount;
    const beforeX = x,
      beforeY = y;
    if (cloth && mesh.fabric) {
      const k = (i / 2) * 3,
        length = mesh.fabric[k] * (skin.length ? 1 : amount);
      if (length) {
        const lag = mesh.fabric[k + 1] * 0.95 + mesh.fabric[k + 2] * 0.6;
        const wave = cloth.wind * Math.cos(lag) + cloth.ripple * Math.sin(lag);
        x += length * (cloth.sway + wave * cloth.dx);
        y += length * (wave * cloth.dy + 0.22 * mesh.fabric[k + 2] * wave);
      }
    }
    if (useSkin) {
      const localX = x,
        localY = y;
      const clothX = x - beforeX,
        clothY = y - beforeY;
      const k = (i / 2) * 5,
        chest = skin[k + 2],
        axis = rig.bones[2].x + offsetX;
      const side = Math.tanh((X - axis) / Math.max(1, rig.face.w)) * rig.face.w;
      x += side * 0.018 * lift * chest * o.breath;
      y -= chest * (Math.abs(side) * 0.015 * o.breath * shoulder + side * 0.007 * shoulderRoll);
      let tx = 0,
        ty = 0,
        fx = 0,
        fy = 0;
      for (let j = 0; j < 5; j++) {
        const a = bones[j],
          w = skin[k + j];
        tx += w * (a[0] * x + a[2] * y + a[4]);
        ty += w * (a[1] * x + a[3] * y + a[5]);
        if (mesh.foundation) {
          fx += w * (a[0] * clothX + a[2] * clothY);
          fy += w * (a[1] * clothX + a[3] * clothY);
        }
      }
      if (join) {
        const armX = m[0] * localX + m[2] * localY + m[4];
        const armY = m[1] * localX + m[3] * localY + m[5];
        tx = armX + attachment * (tx - armX) + pivotX;
        ty = armY + attachment * (ty - armY) + pivotY;
      }
      pos[i] = X + amount * (tx - X);
      pos[i + 1] = Y + amount * (ty - Y);
      if (mesh.foundation) {
        mesh.foundation[i] = X + amount * (tx - X - fx);
        mesh.foundation[i + 1] = Y + amount * (ty - Y - fy);
      }
    } else {
      const weight = weights.length || eye ? 1 : amount;
      pos[i] = x + weight * ((m[0] - 1) * x + m[2] * y + m[4] + pivotX);
      pos[i + 1] = y + weight * (m[1] * x + (m[3] - 1) * y + m[5] + pivotY);
    }
    if (mesh.contact && cfg.followFace) {
      const w = mesh.contact[i / 2] * amount * freedom * clamp(1 - tracked),
        h = bones[4];
      pos[i] += w * (h[0] * X + h[2] * Y + h[4] - pos[i]);
      pos[i + 1] += w * (h[1] * X + h[3] * Y + h[5] - pos[i + 1]);
    }
  }
  if (
    mesh.local ||
    skin.length ||
    weights.length ||
    kind === 'lid' ||
    cfg.role === 'cloth' ||
    cfg.role === 'mouth'
  )
    constrain(mesh, m);
}

export class MotionRenderer {
  readonly adaptivePreview: boolean;
  readonly canvas: HTMLCanvasElement;
  readonly g: WebGLRenderingContext;
  readonly p: WebGLProgram;
  readonly u: Record<string, WebGLUniformLocation | null> = {};
  readonly loc: number[];
  private items: Item[] = [];
  private textures: WebGLTexture[] = [];
  private options = { ...defaultOptions };
  private project: Project | null = null;
  private rig?: Rig;
  private moves?: Rig['simple'];
  private hasMask = false;
  private hasFace = false;
  private lastMotion?: Motion;
  private phase = 0;

  constructor(canvas: HTMLCanvasElement, { adaptivePreview = false } = {}) {
    this.adaptivePreview = adaptivePreview;
    this.canvas = canvas;
    const g = canvas.getContext('webgl', {
      alpha: true,
      // PNG edges already have alpha coverage. Avoid a multisampled
      // framebuffer (and a full-canvas resolve) for every preview frame.
      antialias: false,
      depth: false,
      premultipliedAlpha: true,
    });
    if (!g) throw Error('WebGL tidak tersedia.');
    this.g = g;
    const p = (this.p = program(g));
    g.useProgram(p);
    this.u = {};
    for (const n of [
      'Canvas',
      'Box',
      'Eye',
      'White',
      'Gaze',
      'Lids',
      'Open',
      'Kind',
      'Opacity',
      'Texture',
      'Mask',
    ])
      this.u[n] = g.getUniformLocation(p, 'u' + n);
    this.loc = ['aPos', 'aUV'].map((n) => g.getAttribLocation(p, n));
    this.loc.forEach((n) => g.enableVertexAttribArray(n));
    g.enable(g.BLEND);
    g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
    g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    g.uniform1i(this.u.Texture, 0);
    g.uniform1i(this.u.Mask, 1);
    this.items = [];
    this.textures = [];

  }
  diagnostics() {
    return {
      visible: this.rig?.layers.filter(({ visible }) => visible).length ?? 0,
      vertices: this.items.reduce((sum, { mesh }) => sum + mesh.rest.length / 2, 0),
      estimatedTextureBytes: this.project?.layers.reduce((sum, { box }) => sum + box.w * box.h * 4, 0) ?? 0,
      meshBytes: this.items.reduce((sum, { mesh }) => sum + Object.values(mesh).reduce(
        (bytes, item) => bytes + (ArrayBuffer.isView(item) ? item.byteLength : 0), 0), 0),
      hairBytes: this.items.reduce((sum, { caches }) => sum + caches.reduce(
        (bytes, { data, sample }) => bytes + data.byteLength + sample.byteLength, 0), 0),
      moves: this.moves,
    };
  }

  setProject(project: Project, rig = autoRig(project)) {
    const g = this.g;
    // Chain results depend on the rest skeleton, face and strand geometry.
    // Keep only current-project entries, never old textures or mesh buffers.
    const reuse = new Map<number, Item>();
    if (this.project === project)
      for (const item of this.items) {
        if (item.geometryKey) reuse.set(item.cfg.id, item);
      }
    if (this.project !== project) {
      this.hasMask = false;
      this.textures.forEach((t) => g.deleteTexture(t));
      this.textures = project.layers.map((l) => {
        const tex = requireResource(g.createTexture());
        g.bindTexture(g.TEXTURE_2D, tex);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
        g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, l.image);
        return tex;
      });
      if (!this.adaptivePreview) {
        if (this.canvas.width !== project.w) this.canvas.width = project.w;
        if (this.canvas.height !== project.h) this.canvas.height = project.h;
      }
      this.project = project;
    }
    this.clearMeshes();
    this.rig = rig;
    this.updateMoves();

    this.hasFace = rig.layers.some((c) => c.visible && c.role === 'face' && c.bind === 4);
    for (const cfg of rig.layers) {
      const layer = project.layers[cfg.id],
        eye = cfg.role === 'eye';
      for (const part of eye ? eyeParts(layer, rig.eyes) : [{ box: layer.box }]) {
        const mesh: Mesh = meshFor(layer, cfg, part.box, rig);
        if (part.eye && eyeKind(layer) === 'lid') mesh.lash = lashContour(layer, part.eye, mesh.rest);
        const buffers = [mesh.pos, mesh.uv, mesh.indices].map((arr, i) => {
          const buffer = requireResource(g.createBuffer()),
            type = i === 2 ? g.ELEMENT_ARRAY_BUFFER : g.ARRAY_BUFFER;
          g.bindBuffer(type, buffer);
          g.bufferData(type, arr, i ? g.STATIC_DRAW : g.DYNAMIC_DRAW);
          return buffer;
        });
        const depth = cfg.bind === 4 ? headPlane(cfg.role, brow(layer)) : 0;
        if (depth && hair(cfg.role)) {
          mesh.headFalloff = new Float32Array(mesh.rest.length / 2);
          for (let i = 0; i < mesh.headFalloff.length; i++) {
            const t = clamp((mesh.rest[i * 2 + 1] - rig.face.y) / rig.face.h - 0.2);
            mesh.headFalloff[i] = 1 - t * t * (3 - 2 * t);
          }
        }
        // Snapshot at rebuild time because the touch editor mutates points in place.
        const geometryKey = hair(cfg.role)
          ? JSON.stringify([rig.bones, rig.face, cfg.bind, cfg.chains])
          : null;
        const old = reuse.get(cfg.id);
        const keep = geometryKey && old?.geometryKey === geometryKey;
        this.items.push({
          geometryKey,
          physics: keep && old ? old.physics : null,
          depth,
          cfg,
          layer,
          mesh,
          buffers,
          eye: part.eye,
          kind: eye ? eyeKind(layer) : null,
          tex: this.textures[cfg.id],
          caches: keep && old ? old.caches : [],
        });
      }
    }
    for (const item of this.items)
      if (item.kind === 'iris')
        item.mask = this.items.find((l) => l.eye === item.eye && l.kind === 'white' && l.cfg.visible);
  }
  updateMoves() {
    this.moves = this.rig && visibleMoves(this.rig);
  }
  clearMeshes() {
    for (const l of this.items) for (const b of l.buffers) this.g.deleteBuffer(b);
    this.items = [];
  }
  // Draw one pixel per layer with the same deformed triangles, shader masks,
  // and alpha as the last frame. A single readback gives the entire stack,
  // including covered layers, without changing the preview or exported video.
  pick(x: number, y: number) {
    const g = this.g,
      w = this.canvas.width,
      h = this.canvas.height;
    if (!this.project || !this.rig || !this.lastMotion || !(x >= 0 && x < this.project.w && y >= 0 && y < this.project.h))
      return [];
    const count = this.project.layers.length;
    const target = g.createFramebuffer(),
      color = g.createRenderbuffer();
    try {
      g.bindFramebuffer(g.FRAMEBUFFER, target);
      g.bindRenderbuffer(g.RENDERBUFFER, color);
      g.renderbufferStorage(g.RENDERBUFFER, g.RGBA4, count, 1);
      g.framebufferRenderbuffer(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.RENDERBUFFER, color);
      if (g.checkFramebufferStatus(g.FRAMEBUFFER) !== g.FRAMEBUFFER_COMPLETE) return [];
      g.clearColor(0, 0, 0, 0);
      g.clear(g.COLOR_BUFFER_BIT);
      g.enable(g.SCISSOR_TEST);
      this.render(this.phase ?? 0, {}, { x: Math.floor(x), y: Math.floor(y) });
      const pixels = new Uint8Array(count * 4);
      g.readPixels(0, 0, count, 1, g.RGBA, g.UNSIGNED_BYTE, pixels);
      return this.rig.layers
        .filter((c) => c.visible && pixels[c.id * 4 + 3] > 0)
        .reverse()
        .map((c) => c.id);
    } finally {
      g.disable(g.SCISSOR_TEST);
      g.bindFramebuffer(g.FRAMEBUFFER, null);
      g.bindRenderbuffer(g.RENDERBUFFER, null);
      g.deleteFramebuffer(target);
      g.deleteRenderbuffer(color);
      g.viewport(0, 0, w, h);
    }
  }
  render(t: number, opts: Partial<Options> = {}, pick: Point | null = null) {
    if (!this.project || !this.rig) return;
    const motion = pick
        ? this.lastMotion ?? resolveMoves(defaultOptions)
        : resolveMoves(Object.assign(this.options, defaultOptions, opts), this.moves),
      o = motion.pose,
      g = this.g,
      u = this.u,
      rig = this.rig;
    if (!pick) {
      this.lastMotion = motion;
      this.phase = t;
      g.viewport(0, 0, this.canvas.width, this.canvas.height);
      if (o.transparent) g.clearColor(0, 0, 0, 0);
      else g.clearColor(...o.background, 1);
      g.clear(g.COLOR_BUFFER_BIT);
    }
    g.uniform2f(u.Canvas, this.project.w, this.project.h);
    const q = t - Math.floor(t),
      p = q * 2 * Math.PI;
    const expr = expressionPose(o.expression, p),
      open =
        (o.blink ? blinkAt(q, o.duration, o.blinkSpeed, o.interval) : 1) *
        clamp(1 - (1 - expr.eye) * o.intensity);
    const projection = this.hasFace ? headProjection(q, o, rig.face) : null;
    const bones = poseRig(rig.bones, p, o.motion, o.head, o.breath, o.nod);
    const key = o.rest || pick || motion.holdHair ? null : physicsKey(motion.hair);
    let drivers: Map<number, Float64Array> | undefined;
    for (const item of this.items) {
      const { mesh, layer, cfg, buffers, eye: e, kind, mask } = item,
        b = layer.box;
      if (!cfg.visible) continue;
      if (pick) {
        g.scissor(cfg.id, 0, 1, 1);
        g.viewport(cfg.id - pick.x, pick.y + 1 - this.project.h, this.project.w, this.project.h);
      } else if (o.rest) {
        mesh.pos.set(mesh.rest);
        if (e)
          for (let i = 0; i < mesh.pos.length; i += 2) {
            mesh.pos[i] += e.dx;
            mesh.pos[i + 1] += e.dy;
          }
      } else {
        if (key && item.geometryKey && item.physics !== key) {
          drivers ??= new Map<number, Float64Array>();
          if (!drivers.has(cfg.bind)) drivers.set(cfg.bind, anchorMotion(rig.bones, cfg.bind, motion.hair));
          const drive = drivers.get(cfg.bind);
          item.caches = cfg.chains.map((c) => bake(c, rig.face, motion.hair, drive));
          item.physics = key;
        }
        if (key) for (const c of item.caches) lookup(c, q);
        deform(item, bones, rig, p, motion, expr, open, projection);
      }
      if (mask || !this.hasMask) {
        g.activeTexture(g.TEXTURE1);
        g.bindTexture(g.TEXTURE_2D, mask?.tex || item.tex);
        g.activeTexture(g.TEXTURE0);
        this.hasMask = true;
      }
      g.bindTexture(g.TEXTURE_2D, item.tex);
      g.uniform4f(u.Box, b.x, b.y, b.w, b.h);
      g.uniform1f(u.Opacity, layer.opacity);
      const active = e?.enabled && !o.rest;
      g.uniform1f(u.Kind, active && kind ? kinds[kind] : 0);
      g.uniform2f(u.Gaze, 0, 0);
      if (active) {
        g.uniform4f(u.Eye, e.x, e.y, e.w, e.h);
        g.uniform3f(u.Lids, e.top, e.bottom, e.tilt);
        g.uniform1f(u.Open, 1 - (1 - open) * cfg.influence);
        if (kind === 'iris' && mask) {
          const w = mask.layer.box;
          g.uniform4f(u.White, w.x, w.y, w.w, w.h);
          const x = clamp(o.gazeX + (o.tracking ? 0.38 * Math.sin(p) : 0), -1, 1);
          const y = clamp(o.gazeY + (o.tracking ? 0.18 * Math.sin(2 * p) : 0), -1, 1);
          // Translate geometry, retaining the exact original texture footprint.
          const dx = x * e.w * e.limitX,
            dy = y * e.h * e.limitY;
          if (dx || dy) {
            const m = bones[cfg.bind] || identity;
            if (!pick)
              for (let i = 0; i < mesh.pos.length; i += 2) {
                mesh.pos[i] += m[0] * dx + m[2] * dy;
                mesh.pos[i + 1] += m[1] * dx + m[3] * dy;
              }
            g.uniform4f(u.Box, b.x + dx, b.y + dy, b.w, b.h);
            g.uniform2f(u.Gaze, dx, dy);
          }
        } else g.uniform4f(u.White, 0, 0, 0, 0);
      }
      for (let i = 0; i < 2; i++) {
        g.bindBuffer(g.ARRAY_BUFFER, buffers[i]);
        if (!pick && !i) g.bufferSubData(g.ARRAY_BUFFER, 0, mesh.pos);
        g.vertexAttribPointer(this.loc[i], 2, g.FLOAT, false, 0, 0);
      }
      g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, buffers[2]);
      g.drawElements(g.TRIANGLES, mesh.indices.length, g.UNSIGNED_SHORT, 0);
    }
  }
  dispose() {
    this.clearMeshes();
    this.textures.forEach((t) => this.g.deleteTexture(t));
    this.g.deleteProgram(this.p);
    this.project = null;
  }
}
