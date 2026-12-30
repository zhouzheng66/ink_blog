import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { lstat, readFile, realpath, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { load } from 'cheerio';
import { local } from '../../src/lib/local-ports.mjs';

export const studio = local.studio.origin;
const blog = local.blog.origin;
const wall = local.wall.origin;

async function get(url, options) {
  const res = await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw Error(url + ' HTTP ' + res.status + ' ' + (await res.text()).slice(0, 300));
  return res;
}

async function checkProject(root, pid) {
  const { dev, ino } = await lstat(root, { bigint: true });
  const health = await (await get(studio + '/api/health')).json();
  assert.equal(health.ok, true);
  assert.equal(health.project, dev + ':' + ino, '正在运行的创作台不属于测试目录');
  assert.ok(Number.isSafeInteger(health.pid) && health.pid > 0);
  if (pid !== undefined) assert.equal(health.pid, pid, '创作台进程已改变');
  return health.pid;
}

async function checkPreview(slug, text) {
  // 路由可能先读到创建时的初稿，等待热更新后的正文和图片一同出现。
  for (let i = 0; i < 30; i++) {
    const html = await (await get(blog + '/posts/' + slug + '/')).text();
    const $ = load(html);
    const src = $('.reader-prose img[alt="示例图片"]').attr('src');
    if (src && $('.reader-prose').text().includes(text)) {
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

// 启动器生命周期由各平台管理。这里只能写入当前解压目录中的随机测试稿。
export function studioCheck(root, platform) {
  const slug = platform.toLowerCase() + '-test-' + randomUUID();
  const postsDir = join(root, 'src/content/posts');
  const draft = join(postsDir, slug);
  let pid, created = false;

  async function api(action, data = {}) {
    // 每次写入前重新核对目录和进程，避免服务切换后写入另一项目。
    await checkProject(root, pid);
    const response = await get(studio + '/api/' + action, {
      method: 'POST', headers: { Origin: studio, 'X-Ink': 'studio', 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    return response.json();
  }

  async function check(expectedPid) {
    assert.equal(await realpath(postsDir), postsDir, '测试文章目录不能是软链接');
    pid = await checkProject(root, expectedPid);
    const { posts, workspace } = await api('list');
    assert.equal(workspace.kind, 'new', '发布包未识别为首次建站');
    assert.equal(posts.length, 0, '新项目不应包含示例文章');
    const demo = load(await (await get(studio + '/demo/')).text());
    const sample = demo('a[href^="/demo/posts/"]').first().attr('href');
    assert.ok(sample, '找不到只读示例文章');
    const article = load(await (await get(studio + sample)).text());
    assert.ok(article('.reader-prose').text().trim());
    assert.equal(demo('script').length + article('script').length, 0);
    assert.equal((await api('list')).posts.length, 0);
    const home = await (await get(blog + '/')).text();
    assert.match(home, /ink-version/);
    assert.equal(load(home)('.studio-link').attr('href'), studio + '/');
    await get(wall + '/local-url.js');
    await get(wall + '/state', { headers: { Origin: blog } });
    assert.equal((await (await get(wall + '/health')).json()).wall, true);
    assert.match(await (await get(wall + '/manage/')).text(), /像素墙管理/);

    const title = platform + ' 中英草稿';
    const post = await api('create', { slug, title, body: '初稿', status: 'draft' });
    created = true;
    assert.equal(post.visible, false);
    // 走与粘贴图片相同的本地上传和 WebP 转换流程，不调用模型。
    const bytes = 'iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAIAAADwyuo0AAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEElEQVR4nGMo6FgFRwzIHACoGg0RupJRAwAAAABJRU5ErkJggg==';
    const { src } = await api('upload', { slug, bytes });
    assert.match(src, /^\.\/images\/photo-[a-f0-9-]+\.webp$/);
    assert.equal((await readFile(join(draft, src))).toString('ascii', 8, 12), 'WEBP');
    const text = '修订内容 ' + platform + ' preview';
    const body = text + '\n\n![示例图片](' + src + ')';
    await api('save', { ...post, body });
    const saved = await api('read', { slug });
    assert.equal(saved.title, title);
    assert.equal(saved.body.trimEnd(), body);
    assert.equal(saved.status, 'draft');
    assert.equal(saved.visible, false);
    await api('preview', { slug });
    await checkPreview(slug, text);
  }

  async function cleanup() {
    if (!created) return;
    assert.equal(await realpath(draft), draft, '测试草稿目录已改变');
    await rm(draft, { recursive: true, maxRetries: 3 });
  }

  return { check, cleanup, slug, api };
}
