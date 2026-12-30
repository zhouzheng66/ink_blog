// 服务器侧仅使用 Node.js 标准库。由 SSH 客户端调用，未监听任何网络端口。
import { spawn } from 'node:child_process';
import { lstat, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { decode, encode } from './remote-config.mjs';
import { verifyDomain } from './probe.mjs';
import { reuseFiles } from './reuse.mjs';
import { createPublisher } from '../tools/release/index.mjs';
import { createStore, newId, validateId } from '../tools/release/store.mjs';
import { readJson, writeJson } from '../tools/release/files.mjs';

const root = process.cwd();
const store = createStore(root);
const jobFile = (key) => join(root, 'state/jobs', validateId(key) + '.json');
const lastJob = join(root, 'state/last-job.json');

async function run({ command, origin, id, job, action, request, base, incremental }) {
  const origins = process.env.INK_WALL_ORIGINS?.split(',');
  if (origins && origins[0] !== origin) throw Error('访问地址与服务器部署设置不一致，请先核对服务器配置');
  const publisher = createPublisher({
    root, origin, confirmationHost: new URL(origin).hostname, verifyLive: verifyDomain,
    prepareCandidate: request?.incremental === 1
      ? context => reuseFiles(context, store.release(request.base)) : undefined,
  });
  switch (command) {
    case 'baseline': {
      const current = await store.activeId();
      if (!current) return null;
      const { id, articles, templateHash, pagesHash, origin: configured } = await store.metadata(current);
      if (configured !== origin) throw new Error('目标站点与当前版本的域名不符');
      return { id, articles, templateHash, pagesHash };
    }
    case 'status': {
      const last = await readJson(lastJob).catch((error) => {
        if (error.code !== 'ENOENT') throw error;
      });
      return { ...await publisher.status(), origins, job: last ? await readJson(jobFile(last.key)) : null };
    }
    case 'plan':
      return publisher.planRestore(id);
    case 'prepare': {
      const result = { id };
      if (incremental === 1 && base) {
        if (await store.activeId() !== base) throw Error('当前线上版本发生变化，请重新检查');
        const current = await store.metadata(base);
        if (current.origin !== origin) throw Error('目标站点与当前版本的域名不符');
        Object.assign(result, { incremental: 1, base, files: current.files });
      }
      const candidates = join(root, 'candidates');
      await mkdir(candidates, { recursive: true });
      if (!(await lstat(candidates)).isDirectory()) throw Error('候选目录无效或为符号链接');
      await mkdir(store.candidate(id));
      return result;
    }
    case 'start': {
      if (!['publish', 'restore'].includes(action)) throw new Error('未知发布操作');
      const key = newId();
      await writeJson(jobFile(key), { key, action, id: validateId(request.id), state: 'running' });
      const payload = encode({ command: 'worker', origin, action, request, job: key });
      const worker = spawn(process.execPath, [process.argv[1], payload], { stdio: 'ignore', detached: true });
      worker.unref();
      await writeJson(lastJob, { key });
      return { key };
    }
    case 'worker': {
      const path = jobFile(job);
      const record = await readJson(path);
      if (record.action !== action || record.id !== request.id || record.state !== 'running') {
        throw new Error('任务记录不匹配');
      }
      try {
        const state = action === 'restore' ? await publisher.restore(request) : await publisher.publish(request);
        await writeJson(path, { ...record, state: 'success', current: state.current });
      } catch (error) {
        await writeJson(path, { ...record, state: 'failed', error: error.message });
      }
      return {};
    }
    case 'result':
      return readJson(jobFile(job));
    default:
      throw new Error('未知服务器操作');
  }
}

try {
  console.log(JSON.stringify(await run(decode(process.argv[2]))));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
