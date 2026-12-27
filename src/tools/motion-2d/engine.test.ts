import { PreviewBudget, previewScale } from './preview-budget.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { solveArm } from './articulation.ts';
import { blinkAt, poseRig } from './core.ts';
import { parseManifest } from './manifest.ts';
import { anchorMotion, bake, defaults, lookup } from './physics.ts';
import { videoTimeline } from './video.ts';

test('wrist IK retains both segment lengths at an unreachable target', () => {
  const path = [{ x: 10, y: 10 }, { x: 30, y: 19 }, { x: 47, y: 16 }];
  for (const pinned of [false, true]) {
    const result = solveArm(path, { x: 450, y: 265 }, pinned);
    for (let i = 1; i < path.length; i++) {
      const a = Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
      const b = Math.hypot(result.path[i].x - result.path[i - 1].x, result.path[i].y - result.path[i - 1].y);
      assert.ok(Math.abs(a - b) < 1e-9);
    }
    assert.ok(Math.abs(result.shoulder) <= 0.35 && Math.abs(result.elbow) <= 0.52);
    if (pinned) assert.deepEqual(result.path[1], path[1]);
  }
});

test('bone and hair simulation wrap continuously while a delayed gust reaches the strand', () => {
  const bones = ['root', 'hips', 'chest', 'neck', 'head'].map((name, i) => ({ name, parent: i - 1, x: 29, y: 160 - i * 25 }));
  const face = { x: 30, y: 61, w: 49, h: 62 };
  const path = [{ x: 27, y: 51 }, { x: 18, y: 70 }, { x: 16, y: 89 }, { x: 20, y: 108 }];
  const options = { ...defaults, wind: 1.7 };
  const driver = anchorMotion(bones, 4, options);
  const cache = bake(path, face, options, driver);
  const sample = Array.from(lookup(cache, 0.43));
  assert.notDeepEqual(sample, Array.from(lookup(bake(path, face, { ...options, propagation: 0 }, driver), 0.43)));
  assert.deepEqual(Array.from(lookup(cache, 0)), Array.from(lookup(cache, 1)));
  assert.ok(Math.abs(blinkAt(0.54) - blinkAt(1.54)) < 1e-9);
  assert.notDeepEqual(poseRig(bones, 0, 1), poseRig(bones, Math.PI / 2, 1));
});

test('manifest rejects untrusted layer descriptors and video uses one frame per grid point', () => {
  assert.throws(() => parseManifest({ width: 10, height: 10, stacking: 'bottom-to-top', layers: [{ file: 8 }] }));
  assert.equal(parseManifest({ width: 10, height: 10, stacking: 'bottom-to-top', layers: [{ file: 'layer.png', x: -2 }] })
    .layers[0].x, -2);
  const samples = videoTimeline(6, 60);
  assert.equal(samples.length, 360);
  assert.equal(samples[0].timestamp, 0);
  assert.equal(samples.at(-1)?.phase, 359 / 360);
  assert.equal(samples.reduce((sum, sample) => sum + sample.duration, 0), 6_000_000);
});

test('rig JSON preserves the reference layout and rejects bad geometry, layer IDs and cycles', async () => {
  const { readRig } = await import('./rig-file.ts');
  const face = { x: 50, y: 45, w: 30, h: 35 };
  const base = {
    version: 1,
    source: '[160,180,["arm",{}],["face",{}]]',
    evidence: { neck: true, chest: false, hips: true, shoulders: true },
    bones: ['root', 'hips', 'chest', 'neck', 'head'].map((name, i) => ({ name, parent: i - 1, x: 40, y: 90 - 10 * i })),
    eyes: [],
    body: { x: 20, y: 40, w: 100, h: 140 },
    face,
    layers: [
      { id: 0, role: 'arm', visible: true, pivot: face, bind: 2, influence: 1,
        chains: [[{ x: 12, y: 15 }, { x: 15, y: 24 }, { x: 24, y: 31 }]],
        targets: [{ x: 27, y: 32 }], contact: false },
      { id: 1, role: 'face', visible: true, pivot: face, bind: 4, influence: 1, chains: [] },
    ],
    simple: { head: 'nod' },
  } satisfies import('./types.ts').Rig;
  const saved = { ...base, layers: [...base.layers].reverse() };
  const restored = readRig(JSON.stringify(saved), base);
  assert.deepEqual(restored.layers.map(({ id }) => id), [1, 0]);
  assert.deepEqual(restored.layers[1].targets, [{ x: 27, y: 32 }]);
  assert.deepEqual(restored.simple, { head: 'nod' });
  assert.throws(() => readRig(JSON.stringify({ ...saved, source: 'wrong asset' }), base));
  assert.throws(() => readRig(JSON.stringify({ ...saved, layers: [saved.layers[0], saved.layers[0]] }), base));
  const cyclic = saved.bones.map((bone, i) => i === 1 ? { ...bone, parent: 2 } : bone);
  assert.throws(() => readRig(JSON.stringify({ ...saved, bones: cyclic }), base));
  assert.throws(() => readRig(JSON.stringify({ ...saved, simple: { head: 'invalid' } }), base));
  assert.throws(() => readRig(JSON.stringify({ ...saved, face: { ...face, w: -5 } }), base));
  assert.throws(() => readRig(' '.repeat(1024 * 1024 + 1), base));
});

test('each rig gesture is one undo and an edit after undo discards redo', async () => {
  const { emptyHistory, rigHistory } = await import('./rig-history.ts');
  const base: import('./types.ts').Rig = { version: 1, source: 'fixture',
    evidence: { neck: false, chest: false, hips: false, shoulders: false },
    bones: [], eyes: [], layers: [], face: { x: 0, y: 0, w: 1, h: 1 }, body: { x: 0, y: 0, w: 10, h: 10 } };
  let state = rigHistory(emptyHistory, { type: 'load-project', rig: base });
  for (const x of [2, 4, 6]) {
    state = rigHistory(state, { type: 'edit', group: 'x', change: (rig) => ({ ...rig, face: { ...rig.face, x } }) });
  }
  assert.equal(state.past.length, 1);
  state = rigHistory(state, { type: 'undo' });
  assert.equal(state.rig?.face.x, 0);
  assert.equal(rigHistory(state, { type: 'redo' }).rig?.face.x, 6);
  state = rigHistory(state, { type: 'edit', change: (rig) => ({ ...rig, face: { ...rig.face, y: 5 } }) });
  assert.equal(state.future.length, 0);
  for (let i = 0; i < 63; i++) {
    state = rigHistory(state, { type: 'edit', change: (rig) => ({ ...rig, face: { ...rig.face, x: i } }) });
  }
  assert.equal(state.past.length, 50);
});


test('Motion 2D scales only the playback framebuffer and recovers after sustained fast frames', () => {
  const budget = new PreviewBudget();
  for (let time = 0; time <= 1250; time += 50) budget.sample(time);
  assert.equal(budget.quality, 2 / 3);
  assert.equal(previewScale(0.5, 3, budget.quality, false), 0.5);
  assert.equal(previewScale(0.5, 3, budget.quality, true), 1);
  budget.reset();
  for (let time = 2000; time <= 8400; time += 16) budget.sample(time);
  assert.equal(budget.quality, 1);
  assert.equal(previewScale(0.5, 3, budget.quality, false), 0.75);
});
