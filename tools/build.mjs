import { mkdir, mkdtemp, rm, cp, readFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { readPosts } from './content.mjs';
import { stageSite } from './release/stage.mjs';

async function build(output) {
  const now = Date.now();
  const entries = await readPosts(now);
  await mkdir('.ink', { recursive: true });
  const work = await mkdtemp(resolve('.ink/build-'));
  try {
    await stageSite(work, entries);
    const child = spawnSync(process.execPath, [resolve('node_modules/astro/astro.js'), 'build'], {
      cwd: work,
      stdio: 'inherit',
      windowsHide: true,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        INK_BUILD_TIME: String(now),
        ASTRO_TELEMETRY_DISABLED: '1',
      },
    });
    if (child.status !== 0) throw Error('构建失败，请检查上方提示。');
    const html = await readFile(join(work, 'dist/index.html'), 'utf8');
    if (/127\.0\.0\.1:1?4322\b/.test(html) || html.includes('/@vite/client'))
      throw Error('检测到本地预览入口，已停止发布');
    if (!process.argv[2]) await rm(output, { recursive: true, force: true });
    await cp(join(work, 'dist'), output, { recursive: true, force: false, errorOnExist: true });
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
build(resolve(process.argv[2] || 'dist')).catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
