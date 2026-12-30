const phases = {
  busy: ['获取发布锁'],
  changed: ['复核服务器变化'],
  checksum: ['校验升级包'],
  prepare: ['准备备份和新版程序'],
  stop: ['暂停旧服务', 48],
  backup: ['备份像素墙数据库', 55],
  switch: ['切换服务器程序'],
  start: ['重建后端容器并等待就绪', 70],
  health: ['验证网站入口、已发布首页和发布程序', 88],
  rollback: ['恢复旧程序与数据库，复查服务', 92],
};

function progress(onStep) {
  let pending = '';
  return (chunk, stream) => {
    if (stream !== 'stdout') return;
    const lines = (pending + chunk).split(/\r?\n/);
    pending = lines.pop();
    for (const line of lines) {
      if (Object.hasOwn(phases, line) && phases[line][1]) onStep(...phases[line]);
    }
  };
}

// 远端可能已完成切换。断线后只取回同一笔结果，不重放任何有副作用的操作。
function recover(dir, backup) {
  return `cd ${dir} || exit 1
i=0
while test -d state/publishing.lock && test ! -f ${backup}/result && test "$i" -lt 300; do
  sleep 1
  i=$((i+1))
done
cat ${backup}/result`;
}

export async function apply({ run, dir, stage, script, plan, onStep }) {
  const backup = '.ink-upgrades/' + stage.slice('.upgrade-'.length);
  let outcome;
  try {
    outcome = (await run(script, 420000, progress(onStep))).split('\n').at(-1);
  } catch (error) {
    if (error.fingerprint) throw error;
    onStep('连接中断，正在查询本次升级结果', 95);
    outcome = await run(recover(dir, backup), 330000).catch(() => '');
  }
  const [result, phase] = outcome.split(' ');
  if (result === 'success' && phase === 'health') return {
    state: 'upgraded', localVersion: plan.localVersion, serverVersion: plan.localVersion,
    message: '升级完成，网站和像素墙已通过健康检查。', backup,
  };
  const label = Object.hasOwn(phases, phase) ? phases[phase][0] : '服务器升级';
  if (result === 'rolled-back') throw Error(label + '失败，已自动回滚，旧服务已通过健康检查。');
  if (result === 'rollback-failed') throw Error(label + '失败，自动回滚未通过验证。请人工核查服务器及备份目录 ' + backup + '。');
  if (result === 'unlock-failed') throw Error('服务器未能释放发布锁，请人工核查服务和备份目录 ' + backup + '。');
  if (result === 'aborted') {
    if (phase === 'busy') throw Error('无法获取发布锁，请检查是否有其他发布或升级正在运行。');
    if (phase === 'changed') throw Error('服务器状态或配置发生变化，请重新检查升级。');
    throw Error(label + '失败，未切换旧服务。请检查磁盘空间、权限或重新上传。');
  }
  throw Error('无法确认本次升级结果。请重新检测服务器并核查 ' + backup + '/result，勿重复提交。');
}
