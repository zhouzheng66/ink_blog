import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cat } from '../src/lib/pixel-cat.mjs';
import { initialPixels, frameAt, width, height, cooldown } from '../src/lib/wall.mjs';
import { wallStore } from '../tools/wall/store.mjs';
import { serveWall } from '../tools/wall/server.mjs';

function temporary(t) {
  const directory = mkdtempSync(join(tmpdir(), 'zhou-wall-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return directory;
}
const seed = initialPixels(cat);
const dot = { nick: '访客一', index: 0, previous: seed[0], color: 3 };

test('像素墙持久保存，冷却按访问者分别计算，重启后继续有效', t => {
  let now = Date.now();
  const file = join(temporary(t), 'wall.sqlite');
  const wall = wallStore(file, seed, () => now);
  assert.equal(seed.length, width * height);
  wall.place('anon-id-a', dot);
  wall.close();
  const fresh = wallStore(file, seed, () => now);
  try {
    const a = fresh.state('anon-id-a');
    assert.equal(a.events[0].nick, dot.nick);
    assert(!JSON.stringify(a).includes('anon-id-a'));
    now += cooldown - 1;
    assert.throws(() => fresh.place('anon-id-a', { ...dot, nick: '改名', index: 2 }), { status: 429 });
    assert.throws(() => fresh.place('anon-id-b', dot), { status: 409 });
    fresh.place('anon-id-b', { ...dot, index: 1 });
    now++;
    fresh.place('anon-id-a', { ...dot, index: 2 });
    assert.equal(fresh.state('anon-id-a', 1).events.length, 2);
  } finally { fresh.close(); }
});

test('暂停、版本冲突、恢复和二次恢复保留落笔人和历史', () => {
  const wall = wallStore(':memory:', seed);
  try {
    for (const invalid of [{ index: -1 }, { index: width * height }, { color: 999 }, { color: 1.5 }, { nick: '<标签>' }]) {
      assert.throws(() => wall.place('A', { ...dot, ...invalid }), { status: 400 });
    }
    wall.place('A', dot);
    wall.place('B', { ...dot, nick: '访客二', previous: 3, color: 6 });
    assert.throws(() => wall.manage({ version: 1, target: 0 }), { status: 409 });
    wall.manage({ version: 2, pause: true });
    assert.throws(() => wall.place('C', dot), { status: 423 });
    wall.manage({ version: 2, target: 1 });
    wall.manage({ version: 3, target: 0 });
    wall.manage({ version: 4, target: 2 });
    const history = wall.state('A').events;
    assert.equal(frameAt(seed, history, 3).owners.get(0).nick, dot.nick);
    assert.deepEqual(frameAt(seed, history, 4).pixels, seed);
    assert.equal(frameAt(seed, history).owners.get(0).nick, '访客二');
    wall.manage({ version: 5, pause: false });
    wall.place('C', { ...dot, previous: 6 });
    assert.equal(wall.state('C').version, 6);
  } finally { wall.close(); }
});

test('读者来源可画一格，没有管理权限，外部来源不能访问画墙接口', async t => {
  const service = await serveWall({ directory: temporary(t), port: 0 });
  const base = 'http://127.0.0.1:' + service.address().port;
  try {
    const origin = 'http://127.0.0.1:4321';
    const state = await fetch(base + '/state', { headers: { origin } });
    assert.equal(state.status, 200);
    const cookie = state.headers.get('set-cookie').split(';')[0];
    const post = (url, data) => fetch(base + url, {
      method: 'POST', headers: { origin, cookie, 'X-Ink': 'manage', 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    assert.equal((await post('/place', dot)).status, 200);
    assert.equal((await post('/manage', { version: 1, target: 0 })).status, 403);
    assert.equal((await fetch(base + '/state', { headers: { origin: 'https://example.org' } })).status, 403);
  } finally {
    // 等待 SQLite 句柄释放后再由测试清理目录，Windows 不允许删除打开的文件。
    await new Promise(resolve => service.close(resolve));
  }
});
