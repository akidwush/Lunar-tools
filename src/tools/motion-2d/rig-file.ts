import { roles } from './core.ts';
import { isMove, isPart } from './simple.ts';
import type { Binding, Bone, Box, Eye, Moves, Point, Rig } from './types.ts';

export const MAX_RIG_BYTES = 1024 * 1024;
const invalid = 'Konfigurasi rig rusak atau tidak cocok dengan aset.';

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error(invalid);
  return Object.fromEntries(Object.entries(value));
}

function number(value: unknown, min: number, max: number, integer = false): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max ||
      (integer && !Number.isInteger(value))) throw Error(invalid);
  return value;
}

function boolean(value: unknown): boolean {
  if (typeof value !== 'boolean') throw Error(invalid);
  return value;
}

function array(value: unknown, min: number, max: number): unknown[] {
  if (!Array.isArray(value) || value.length < min || value.length > max) throw Error(invalid);
  return value;
}

function point(value: unknown): Point {
  const v = record(value);
  return { x: number(v.x, -4096, 4096), y: number(v.y, -4096, 4096) };
}

function box(value: unknown): Box {
  const v = record(value);
  return { ...point(v), w: number(v.w, 0.1, 8192), h: number(v.h, 0.1, 8192) };
}

function eye(value: unknown): Eye {
  const v = record(value);
  return { ...point(v), w: number(v.w, 0.5, 4096), h: number(v.h, 0.5, 4096),
    dx: number(v.dx, -4096, 4096), dy: number(v.dy, -4096, 4096),
    top: number(v.top, -2, -0.05), bottom: number(v.bottom, 0.05, 2),
    tilt: number(v.tilt, -1, 1), limitX: number(v.limitX, 0, 0.5),
    limitY: number(v.limitY, 0, 0.5), enabled: boolean(v.enabled) };
}

function readBones(value: unknown): Bone[] {
  const rows = array(value, 5, 64);
  const bones = rows.map((row, i): Bone => {
    const v = record(row);
    if (typeof v.name !== 'string' || v.name.length > 128) throw Error(invalid);
    return { ...point(v), name: v.name, parent: i ? number(v.parent, 0, rows.length - 1, true)
      : number(v.parent, -1, -1, true) };
  });
  for (let i = 0; i < bones.length; i++) {
    let cursor = i;
    for (let hops = 0; cursor !== -1; hops++) {
      if (hops >= bones.length) throw Error(invalid);
      cursor = bones[cursor].parent;
    }
  }
  return bones;
}

function binding(value: unknown, base: Rig, bones: Bone[]): Binding {
  const v = record(value);
  const id = number(v.id, 0, base.layers.length - 1, true);
  const role = roles.find((key) => key === v.role);
  if (!base.layers.some((layer) => layer.id === id) || !role) throw Error(invalid);
  const arm = role === 'arm';
  const chains = array(v.chains, arm ? 1 : 0, arm ? 2 : 8)
    .map((path) => array(path, arm ? 3 : 2, arm ? 3 : 16).map(point));
  const result: Binding = { id, role, chains, pivot: point(v.pivot), visible: boolean(v.visible),
    bind: number(v.bind, -1, bones.length - 1, true), influence: number(v.influence, 0, 1) };
  if (v.contact !== undefined) result.contact = boolean(v.contact);
  if (v.followFace !== undefined) result.followFace = boolean(v.followFace);
  if (v.fabric !== undefined) {
    const fabric = record(v.fabric);
    result.fabric = { pin: number(fabric.pin, 0.05, 0.9), sway: number(fabric.sway, 0, 2) };
  }
  if (v.targets !== undefined || v.pinnedShoulders !== undefined) {
    if (!arm) throw Error(invalid);
    if (v.targets !== undefined) result.targets = array(v.targets, chains.length, chains.length)
      .map((target) => target === null ? null : point(target));
    if (v.pinnedShoulders !== undefined) result.pinnedShoulders = array(v.pinnedShoulders, chains.length, chains.length).map(boolean);
  }
  return result;
}

export function readRig(text: string, base: Rig): Rig {
  let v: Record<string, unknown>;
  try {
    if (text.length > MAX_RIG_BYTES) throw Error(invalid);
    const parsed: unknown = JSON.parse(text);
    v = record(parsed);
  } catch {
    throw Error(invalid);
  }
  if (v.version !== 1 || v.source !== base.source) throw Error(invalid);
  const bones = readBones(v.bones);
  const layers = array(v.layers, base.layers.length, base.layers.length).map((layer) => binding(layer, base, bones));
  if (new Set(layers.map((layer) => layer.id)).size !== layers.length) throw Error(invalid);
  let simple: Moves | undefined;
  if (v.simple !== undefined) {
    simple = {};
    for (const [key, move] of Object.entries(record(v.simple))) {
      if (!isPart(key) || !isMove(key, move)) throw Error(invalid);
      simple = { ...simple, [key]: move };
    }
  }
  const e = v.evidence === undefined ? base.evidence : record(v.evidence);
  const evidence = { neck: boolean(e.neck), chest: boolean(e.chest), hips: boolean(e.hips), shoulders: boolean(e.shoulders) };
  return { version: 1, source: base.source, bones, layers, eyes: array(v.eyes, 0, 2).map(eye),
    body: box(v.body), face: box(v.face), evidence, simple };
}
