import { createInterface } from 'node:readline/promises';
import { createRemote } from './adapter.mjs';
import { remoteConfig } from './remote-config.mjs';

function report(plan) {
  console.log('对比版本', plan.base || '首次上线', '→', plan.id);
  for (const [key, title] of [['added', '新增'], ['updated', '更新'], ['removed', '下线']]) {
    for (const post of plan.changes[key]) console.log(title, post.title, '/posts/' + post.slug + '/');
  }
  if (plan.changes.siteChanged) console.log('站点设置、页面或资源发生变化');
  console.log('产物文件', plan.files, '跳过未公开文章', plan.skipped);
  for (const warning of plan.warnings) console.warn(warning);
}

async function confirm(plan, origin) {
  const questions = createInterface({ input: process.stdin, output: process.stdout });
  const request = { id: plan.id, base: plan.base };
  try {
    const removed = plan.changes.removed.length;
    if (removed) {
      const value = await questions.question(`将下线 ${removed} 篇文章，请输入篇数确认，回车取消 > `);
      if (value.trim() !== String(removed)) return null;
      request.confirmCount = removed;
      if (plan.nextCount === 0) {
        const host = new URL(origin).hostname;
        if ((await questions.question(`将清空文章，请输入 ${host} 确认 > `)).trim() !== host) return null;
        request.confirmHost = host;
      }
    } else if ((await questions.question('确认切换线上版本？[y/N] ')).trim().toLowerCase() !== 'y') {
      return null;
    }
    return request;
  } finally {
    questions.close();
  }
}

async function main() {
  const [mode, target] = process.argv.slice(2);
  if (!['publish', 'status', 'rollback'].includes(mode)) throw new Error('请使用 publish、status 或 rollback <版本号>');
  const remote = createRemote(remoteConfig(process.env));
  const { origin, host, dir } = remote;
  console.log('目标', origin, host, dir);
  if (mode === 'status') {
    const { current, versions, job } = await remote.status();
    console.log('当前版本', current || '尚未发布');
    console.table(versions.map(({ id, createdAt, posts }) => ({ id, createdAt, posts })));
    if (job) console.log('最近任务', job);
    return;
  }

  const plan = mode === 'rollback' ? await remote.planRestore(target) : await remote.check();
  if (plan.build) console.log('本次生成文章页', plan.build.rendered, '复用', plan.build.reused);
  const { added, updated, removed, siteChanged } = plan.changes;
  if (plan.id === plan.base || (mode === 'publish' && !added.length && !updated.length && !removed.length && !siteChanged)) {
    console.log('与线上一致');
    return;
  }
  report(plan);
  const request = await confirm(plan, origin);
  if (!request) return console.log('已取消');
  console.log('正在切换并验证线上版本');
  const { current } = mode === 'publish' ? await remote.publish(request) : await remote.restore(request);
  console.log('已上线', current, origin);
}

main().catch((err) => {
  console.error(err.stderr || err.message);
  process.exitCode = 1;
});
