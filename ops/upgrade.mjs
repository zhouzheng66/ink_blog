import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { apply } from './upgrade/result.mjs';
import { remoteConfig, withProfile } from './remote-config.mjs';
import { copyArgs, ssh } from './transport.mjs';
import { runtimeProgram } from './runtime.mjs';
import { inspection, transaction } from './upgrade/scripts.mjs';
import { upgradePlan } from './upgrade/plan.mjs';

function session(config, executor) {
  const target = withProfile(remoteConfig({
    INK_SITE: config.origin, INK_SSH_HOST: config.host, INK_REMOTE_DIR: config.dir,
  }), config);
  const { dir, host } = target;
  async function run(script, timeout = 60000, onOutput) {
    const { stdout } = await executor('ssh', [...ssh, host, script], { timeout, sensitive: !onOutput, onOutput });
    return stdout.trim();
  }
  async function inspect(program) {
    const status = await run(await inspection(target));
    return upgradePlan(program, status);
  }
  async function upload(folder, stage) {
    await executor('rsync', [...copyArgs, folder + '/', host + ':' + dir + '/' + stage + '/'], { timeout: 90000 });
  }
  return { target, run, inspect, upload };
}

export async function checkUpgrade(config, executor) {
  return session(config, executor).inspect(await runtimeProgram());
}

export async function upgrade(config, base, executor, onStep = () => {}) {
  const { target, run, inspect, upload } = session(config, executor);
  const folder = await mkdtemp(join(tmpdir(), 'ink-upgrade-'));
  try {
    onStep('复核服务器和本地版本', 8);
    const program = await runtimeProgram(folder);
    const plan = await inspect(program);
    if (plan.state !== 'available') throw Error(plan.message);
    if (base !== plan.base) throw Error('检查后服务器或本地程序已变化，请重新检查升级。');

    const { dir } = target;
    const stage = await run('test ! -L ' + dir + ' && cd ' + dir + ' && mktemp -d .upgrade-XXXXXXXX');
    if (!/^\.upgrade-[a-zA-Z0-9]{8}$/.test(stage)) throw Error('创建升级暂存目录失败。');
    let started = false;
    try {
      onStep('上传新版服务器程序', 22);
      await upload(folder, stage);
      const script = await transaction(target, { stage, program, snapshot: plan.snapshot });
      onStep('校验程序、锁定发布并备份原配置', 38);
      started = true;
      return await apply({ run, dir, stage, script, plan, onStep });
    } finally {
      // 交接后由服务器清理，不能因本机断线而删除仍在使用的文件。
      if (!started) await run('cd ' + dir + ' && rm -rf -- ' + stage).catch(() => {});
    }
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
