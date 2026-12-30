const blocked = {
  missing: '未发现一键部署的服务，请先完成部署。',
  legacy: '仅支持由一键部署管理的 Nginx 站点，无法升级手动部署或 Caddy 站点。',
  mismatch: '服务器绑定的访问地址与当前设置不符，请核对域名和 IP。',
  unsafe: '运行目录、数据库或版本记录异常，请检查目录权限、链接和文件完整性。',
  busy: '服务器正在发布或升级，请稍后重试。',
  tools: '升级需要 Docker Compose、curl 和 sha256sum，请先检查服务器环境。',
  stopped: '后端未正常运行，请先检测服务器并恢复原服务。',
  incompatible: '请用原部署账户连接，并核对容器配置、挂载目录、镜像和运行状态。当前无法保证恢复旧版，已停止升级。',
  unhealthy: '网站或发布程序未通过健康检查，请恢复原服务后再升级。',
};

function newer(a, b) {
  const remote = a.split('.').map(Number);
  const local = b.split('.').map(Number);
  const different = remote.findIndex((part, i) => part !== local[i]);
  return different >= 0 && remote[different] > local[different];
}

const label = (version, build) => 'v' + version + ' · ' + build.slice(0, 8);

export function upgradePlan({ version, build }, status) {
  const localVersion = label(version, build);
  const result = { localVersion, serverVersion: '未知', changes: [], state: 'blocked' };
  if (Object.hasOwn(blocked, status)) return { ...result, message: blocked[status] };
  const match = /^ready (legacy|\d{1,8}\.\d{1,8}\.\d{1,8}) (-|[a-f0-9]{64}) ([a-f0-9]{64})$/.exec(status);
  if (!match || (match[1] === 'legacy') !== (match[2] === '-')) throw Error('服务器版本检测返回异常，请检查 SSH 登录脚本。');
  const [, remote, hash, snapshot] = match;
  const legacy = remote === 'legacy';
  result.serverVersion = legacy ? '旧版（未记录版本）' : label(remote, hash);
  if (!legacy && newer(remote, version)) return { ...result, message: '服务器版本较新，已阻止降级。请先更新本机创作台。' };
  if (version === remote && build === hash) return { ...result, state: 'current', message: '服务运行正常，已是本机版本。' };
  return {
    ...result, state: 'available', snapshot,
    base: [version, build, snapshot].join('/'),
    message: version === remote ? '服务运行正常。同版本的程序内容不同，可切换到本机构建。' : '服务运行正常，可以升级到本机版本。',
    changes: [
      '更新读者站、像素墙和发布程序，记录服务器版本及文件校验值。',
      '升级验证期间暂停像素墙落笔，避免回滚丢失新记录。',
    ],
  };
}
