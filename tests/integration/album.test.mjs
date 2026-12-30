import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import test from 'node:test';
import { load } from 'cheerio';
import { chromium, webkit } from 'playwright';
import { albumDirectory, albumFile, albumFiles } from '../../src/lib/album.mjs';
import { albumHandlers } from '../../tools/studio/album.mjs';
import { staticSite } from '../../tools/studio/static.mjs';
import { packageFixture } from '../fixtures/installed.mjs';
import { fixturePost } from '../fixtures/project.mjs';

// 只发布到测试工作区。用正式产物检查主页，避免误把创作台预览入口带到线上。
test('主页相框 · 封面轮播、按需浏览与相册单独更新', async t => {
  const { root, run } = await packageFixture(t);
  await fixturePost(root, {
    slug: 'example', title: '示例文章', body: '正文', status: 'published', publishedAt: '2025-01-01T00:00:00Z',
  });
  const api = albumHandlers(root);
  for (const name of ['ocean', 'walk']) {
    const bytes = await readFile(join(root, 'public/paper/' + name + '.webp'));
    await api.albumUpload({ ...await api.albumInfo(), bytes: bytes.toString('base64') });
  }
  const album = await api.albumInfo();
  const [first, second] = album.photos;
  first.caption = '海风';
  second.caption = '山路 <日落> & 晚风';
  const saved = await api.albumSave({ ...album, cover: second.id });
  await writeFile(join(albumDirectory(root), 'unused.webp'), '仅本机');

  const publish = async () => {
    const result = await run('--input-type=module', '-e', `
      import { createPublisher } from './tools/release/index.mjs';
      const api = createPublisher({ root: '.ink/album-test', origin: 'https://sample.test' });
      const plan = await api.check();
      const { current } = await api.publish(plan);
      console.log(JSON.stringify({ current, ...plan }));
    `);
    const plan = JSON.parse(result.stdout);
    assert.equal(plan.current, plan.id);
    assert.equal(plan.changes.siteChanged, true);
    return plan;
  };

  const site = join(root, '.ink/album-test/current');
  await publish();
  assert.deepEqual((await readdir(join(site, 'album'))).sort(), albumFiles(saved).sort());
  await testViewer(t, site, second, first);

  const one = await api.albumSave({ ...saved, cover: first.id, photos: [first] });
  const next = await publish();
  assert.deepEqual(next.build, { rendered: 0, reused: 1 });
  assert.deepEqual((await readdir(join(site, 'album'))).sort(), albumFiles(one).sort());
  const home = async () => load(await readFile(join(site, 'index.html'), 'utf8'));
  const single = await home();
  assert.equal(single('.album-pagination[hidden]').length, 1);
  assert.equal(single('.snapshot span').text(), first.caption);
  assert.ok(!single.html().includes(second.id));

  await api.albumSave({ ...one, cover: null, photos: [] });
  await publish();
  const empty = await home();
  assert.equal(empty('.snapshot img').attr('src'), '/paper/ocean.webp');
  assert.equal(empty('.album-empty a, .album-strip, .album-stage').length, 0);
  assert.equal(empty('.album-empty p').text(), '还没有照片');
  await assert.rejects(readdir(join(site, 'album')), { code: 'ENOENT' });
});

async function testViewer(t, site, cover, first) {
  const serve = staticSite(() => site);
  const server = createServer((req, res) => serve(req, res, new URL(req.url, 'http://localhost').pathname));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const executablePath = process.env.INK_TEST_WEBKIT;
  const browser = await (executablePath ? webkit : chromium).launch({ executablePath });
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    page.setDefaultTimeout(8000);
    await page.clock.install();
    await page.clock.pauseAt(Date.now() + 60_000);
    const images = [];
    page.on('request', req => {
      const path = new URL(req.url()).pathname;
      if (path.startsWith('/album/')) images.push(path);
    });
    await page.goto('http://127.0.0.1:' + server.address().port + '/');
    const frame = page.locator('.snapshot');
    assert.equal(await frame.textContent().then(text => text.trim()), cover.caption);
    assert.equal(await page.locator('.album-manage, .album-add').count(), 0);
    assert.deepEqual(images, ['/album/' + albumFile(cover.id, true)]);

    // 轮播从相框进入视口开始。等浏览器交付首次可见性通知，再推进虚拟时间。
    const inView = () => frame.evaluate(el => new Promise(resolve => {
      const observer = new IntersectionObserver(([entry]) => {
        observer.disconnect();
        resolve(entry.isIntersecting);
      });
      observer.observe(el);
    }));
    const advance = async (ms, expected) => {
      await page.clock.fastForward(ms);
      await frame.locator(`img[src$="/album/${albumFile(expected.id, true)}"]`).evaluate(img => img.decode());
      assert.equal(await frame.locator('.photo-label').textContent(), expected.caption);
    };
    assert.ok(await inView());
    await advance(4999, cover);
    await advance(1, first);
    assert.ok(images.every(path => path.endsWith('-thumb.webp')));
    await frame.click();
    const caption = page.locator('#album figcaption');
    assert.equal(await caption.textContent(), first.caption);
    await page.mouse.move(1, 1);
    await advance(5000, first);
    assert.equal(await caption.textContent(), first.caption);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Escape');
    await advance(0, cover);

    const box = await frame.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await advance(5000, cover);
    await page.mouse.down();
    await page.mouse.move(box.x + 25, box.y + box.height, { steps: 6 });
    await advance(5000, cover);
    await page.mouse.up();
    assert.equal(await page.locator('#album').isVisible(), false);
    await page.click('.rearrange');
    await frame.click();
    const full = page.locator('[data-photo]');
    await full.waitFor();
    assert.equal(await full.getAttribute('src').then(src => new URL(src).pathname), '/album/' + albumFile(cover.id));
    assert.equal(await caption.textContent(), cover.caption);
    await page.keyboard.press('ArrowRight');
    assert.equal(await caption.textContent(), '海风');
    await page.click('[data-previous]');
    assert.equal(await caption.textContent(), cover.caption);
    await page.locator('.album-strip a').first().click();
    assert.equal(await caption.textContent(), '海风');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#album').isVisible(), false);
    await page.mouse.click(1, 1);
    await advance(0, first);
    await advance(5000, cover);
    await advance(5000, first);

    await page.setViewportSize({ width: 320, height: 640 });
    await frame.click();
    await full.waitFor();
    assert.ok(await page.locator('#album').evaluate(el => el.scrollWidth <= el.clientWidth));
    const stage = page.locator('.album-stage');
    for (const [type, clientX] of [['pointerdown', 230], ['pointerup', 70]]) {
      await stage.dispatchEvent(type, { pointerId: 3, pointerType: 'touch', isPrimary: true, clientX, clientY: 250 });
    }
    assert.equal(await caption.textContent(), cover.caption);
    await page.click('[data-album-close]');
    assert.equal(await page.locator('#album').isVisible(), false);
    await page.setViewportSize({ width: 1200, height: 800 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload();
    assert.ok(await inView());
    await advance(5000, cover);
  } finally {
    await browser.close();
  }
}
