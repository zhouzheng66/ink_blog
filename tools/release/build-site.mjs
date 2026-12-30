import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { planBuild } from './build-cache.mjs';
import { copyPost, stageSite } from './stage.mjs';
import { readJson } from './files.mjs';

const execute = promisify(execFile);

async function astro(work, env) {
  try {
    await execute(process.execPath, [resolve('node_modules/astro/astro.js'), 'build'], {
      cwd: work, windowsHide: true, timeout: 120_000, maxBuffer: 8 * 1024 * 1024,
      env: { ...process.env, ...env, NODE_ENV: 'production', ASTRO_TELEMETRY_DISABLED: '1', FORCE_COLOR: '0' },
    });
  } catch (error) {
    throw Error((error.stderr || error.stdout || error.message).trim().slice(-3000));
  }
}

export async function buildSite(output, id, origin, { root, posts }) {
  await mkdir('.ink', { recursive: true });
  const work = await mkdtemp(resolve('.ink/build-'));
  try {
    await stageSite(work, []);
    const visible = posts.filter(post => post.visible);
    const plan = await planBuild({ work, root, origin, posts: visible, id });
    let entries = plan.reused;
    const dist = plan.unchanged ? plan.dest : join(work, 'dist');
    if (!plan.unchanged) {
      for (const [i, post] of visible.entries()) {
        if (!plan.pages.has(post.slug)) await copyPost(work, post, plan.rows[i].images);
      }
      await writeFile(join(work, '.ink-reused.json'), JSON.stringify(plan.reused));
      await astro(work, {
        INK_SITE: origin, INK_VERSION: id, INK_BUILD_TIME: String(Date.now()), INK_BUILD_CATALOG: '1',
      });
      entries = await readJson(join(work, '.ink-catalog.json'));
      if (plan.reused.length) await cp(plan.dest, dist, { recursive: true, force: false });
    }
    await plan.verifyInputs();
    const html = await readFile(join(dist, 'index.html'), 'utf8');
    if (/127\.0\.0\.1:1?4322\b/.test(html) || html.includes('/@vite/client'))
      throw Error('检测到本地预览入口，已停止发布');
    await cp(dist, output, { recursive: true, force: false, errorOnExist: true });
    return { stats: plan.stats, pages: plan.pages, commit: files => plan.commit(entries, files) };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
