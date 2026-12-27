import assert from 'node:assert/strict';
import test from 'node:test';
import { createShakeDetector } from '../src/scripts/portrait-shake.mjs';

function replay(xs, { width = 310, interval = 180, ys = [] } = {}) {
  const shake = createShakeDetector(width);
  return xs.findIndex((x, i) => shake({ x, y: ys[i] ?? 0 }, i * interval));
}

test('从中间起手，左右两个来回触发，横向幅度随小人尺寸变化', () => {
  assert.equal(replay([30, -30, 30, -30]), 3);
  assert.equal(replay([-17, 17, -17, 17], { width: 72 }), 3);
  assert.equal(replay([-17, 17, -17, 17]), -1);
});

test('同向移动只更新端点，按有效换向次数判断', () => {
  assert.equal(replay([26, 49, 80, 78, 90, 60, 50, 40, 5, 30, 60, 15], { interval: 45 }), 11);
  assert.equal(replay([68, -68, 68]), -1);
  assert.equal(replay([40, 75, 70, 77, 69, 76, 68]), -1);
});

test('上下摇晃、慢速挪动或中途停顿不触发', () => {
  const xs = [-70, 70, -70, 70];
  assert.equal(replay(xs, { ys: [120, -120, 120, -120] }), -1);
  assert.equal(replay(xs, { interval: 480 }), -1);
  const shake = createShakeDetector(100);
  const times = [0, 110, 800, 940];
  assert.ok(xs.every((x, i) => !shake({ x, y: 0 }, times[i])));
});
