import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { lstat, readFile, realpath, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';
import { load } from 'cheerio';

if (!process.argv[2]) throw Error('请指定便携版解压后的测试目录。');
const root = await realpath(process.argv[2]);
assert.notEqual(root, await realpath('.'), '请使用独立解压目录');
const studio = 'http://127.0.0.1:4322';
const blog = 'http://127.0.0.1:4321';
const wall = 'http://127.0.0.1:4335';
const slug = 'windows-test-' + randomUUID();
const draft = join(root, 'src/content/posts', slug);
let created = false;

async function get(url, options) {
  const res = await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw Error(url + ' HTTP ' + res.status + ' ' + (await res.text()).slice(0, 300));
  return res;
}

async function api(action, data = {}) {
  const response = await get(studio + '/api/' + action, {
    method: 'POST', headers: { Origin: studio, 'X-Ink': 'studio', 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  return response.json();
}

// 在构建机的 Edge 中使用真实创作台，核对 Windows 快捷键确实写进解压目录。
async function checkBrowser() {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ channel: 'msedge' });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(15000);
    await page.goto(studio);
    await page.locator('.title[data-edit="' + slug + '"]').click();
    const body = page.locator('#body');
    await body.waitFor();
    const updated = (await body.inputValue()).trimEnd() + '\n\n从 Edge 保存';
    await body.fill(updated);
    const saved = page.waitForResponse(studio + '/api/save');
    await body.press('Control+s');
    assert.equal((await saved).status(), 200);
    assert.equal((await api('read', { slug })).body.trimEnd(), updated);
    console.log('PASS: Edge Ctrl+S');
  } finally { await browser.close(); }
}

async function check(pid) {
  const health = await (await get(studio + '/api/health')).json();
  const dir = await lstat(root, { bigint: true });
  assert.equal(health.pid, pid);
  assert.equal(health.project, dir.dev + ':' + dir.ino);
  assert.equal(health.ok, true);
  const { posts } = await api('list');
  assert.equal(posts.length, 87);
  assert.ok(posts.every(post => post.visible));
  assert.match(await (await get(blog + '/')).text(), /ink-version/);
  assert.equal((await (await get(wall + '/health')).json()).wall, true);
  assert.match(await (await get(wall + '/manage/')).text(), /像素墙管理/);

  const title = 'Windows 中英草稿';
  const post = await api('create', { slug, title, body: '初稿', status: 'draft' });
  created = true;
  assert.equal(post.visible, false);
  // 走与粘贴图片相同的本地上传和 WebP 转换流程，不调用模型。
  const bytes = 'iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAIAAADwyuo0AAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEElEQVR4nGMo6FgFRwzIHACoGg0RupJRAwAAAABJRU5ErkJggg==';
  const { src } = await api('upload', { slug, bytes });
  assert.match(src, /^\.\/images\/photo-[a-f0-9-]+\.webp$/);
  assert.equal((await readFile(join(draft, src))).toString('ascii', 8, 12), 'WEBP');
  const body = '修订内容 Windows preview\n\n![示例图片](' + src + ')';
  await api('save', { ...post, body });
  const saved = await api('read', { slug });
  assert.equal(saved.title, title);
  assert.equal(saved.body.trimEnd(), body);
  assert.equal(saved.status, 'draft');
  await api('preview', { slug });
  // 路由可能先读到创建时的初稿，等待热更新后的正文和图片一同出现。
  for (let i = 0; i < 30; i++) {
    const html = await (await get(blog + '/posts/' + slug + '/')).text();
    const $ = load(html);
    const src = $('.reader-prose img[alt="示例图片"]').attr('src');
    if (src && $('.reader-prose').text().includes('修订内容 Windows preview')) {
      const url = new URL(src, blog);
      assert.equal(url.origin, blog);
      const image = await get(url);
      assert.match(image.headers.get('content-type'), /^image\//);
      assert.ok((await image.arrayBuffer()).byteLength > 0);
      return;
    }
    await delay(300);
  }
  throw Error('草稿预览没有显示最新的正文和图片。');
}

const app = spawn(join(root, 'InkBlog.exe'), ['--headless'], {
  cwd: root, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, timeout: 240000,
});
app.stderr.pipe(process.stderr);
const closed = new Promise(resolve => app.once('close', resolve));
await once(app, 'spawn');
const lines = createInterface({ input: app.stdout });
try {
  const [line] = await Promise.race([once(lines, 'line', { signal: AbortSignal.timeout(145000) }), closed.then(() => [''])]);
  assert.match(line, /^INK_BLOG_READY \d+$/, '启动器未返回服务进程号');
  await check(Number(line.split(' ')[1]));
  if (process.argv.includes('--edge')) await checkBrowser();
} finally {
  if (!app.stdin.destroyed) app.stdin.end('stop\n');
  const code = await closed;
  if (created) await rm(draft, { recursive: true, maxRetries: 3 });
  assert.equal(code, 0, '启动器未正常退出');
}
console.log('Windows 便携版验证通过，87 篇文章、保存、读回、图片转换、预览、像素墙和退出均正常。');
