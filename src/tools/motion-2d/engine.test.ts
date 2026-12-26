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
