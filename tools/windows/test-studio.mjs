import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { studio, studioCheck } from '../testing/studio.mjs';

if (!process.argv[2]) throw Error('请指定便携版解压后的测试目录。');
const root = await realpath(process.argv[2]);
assert.notEqual(root, await realpath('.'), '请使用独立解压目录');
const { check, cleanup, slug, api } = studioCheck(root, 'Windows');

// 在构建机的 Edge 中使用真实创作台，核对 Windows 快捷键确实写进解压目录。
async function checkBrowser() {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ channel: 'msedge' });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(15000);
    await page.goto(studio);
    await page.locator('#shelf[data-ready]').waitFor();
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
  await cleanup();
  assert.equal(code, 0, '启动器未正常退出');
}
console.log('Windows 便携版验证通过，首次建站空稿架、保存、读回、图片转换、预览、像素墙和退出均正常。');
