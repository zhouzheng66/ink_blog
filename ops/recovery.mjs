import { privilege } from './transport.mjs';

// 只将固定的原因摘要交给模型。安全边界由本地阶段和错误证据决定。
export function classifyFailure(step, error) {
  const text = error.message + ' ' + (error.hint || '');
  const issue = (category, reason, actions = []) => ({ category, reason, actions });
  if (error.state === 'legacy') return issue('legacy', '目录内有旧版部署，请先备份并安排迁移。助手不会停止 Caddy。');
  if (error.state === 'occupied') return issue('directory', '目录已有文件或不可写。请改用空的专用目录，现有文件会保留。');
  if (error.state === 'mismatch') return issue('binding', '已有部署绑定了不同的访问地址。请核对设置。');
  if (/指纹|host key verification|host identification/i.test(text))
    return issue('hostKey', 'SSH 主机身份验证失败。请独立核对主机指纹。');
  if (/登录失败|管理员权限|permission denied|authentication failed|not authorized|sudo:|权限不足/i.test(text))
    return issue('permission', 'SSH 登录或操作权限不足。请核对账户、私钥和 sudo 授权。');
  if (/证书签发失败|Certbot 未返回/.test(text))
    return issue('certificate', '请核对域名的 A 和 AAAA 记录、公网 80 端口及签发限制。为避免重复申请证书，已停止自动重试。');
  if (/证书自动续期|续期任务/.test(text))
    return issue('renewal', '请检查 systemd 续期任务及同名文件，已有任务不会被覆盖。');
  if (/网站端口|address already in use|port is already allocated|ports are not available|bind: address/i.test(text))
    return issue('port', '网站端口已被占用。请核对已有服务，助手不会停止其他网站。');
  if (step === 'imageFetch' && /ENOSPC|no space left|disk quota/i.test(text))
    return issue('space', '本机没有足够空间准备部署镜像，请检查本机磁盘。');
  if (/no space left|disk quota|insufficient space/i.test(text))
    return issue('space', '服务器可用空间或配额不足，请核对磁盘。');
  if (/not signed|gpg error|NO_PUBKEY|bad signature|signature verification|certificate verification failed/i.test(text))
    return issue('signature', '软件源或证书校验失败。请核对系统时间和可信软件源。');
  if (/不支持自动安装|发行代号/.test(text))
    return issue('platform', '当前系统无法自动安装，请核对发行版和软件源。');
  if (step === 'nginxApply' || (step === 'nginxCheck' && /Nginx/.test(text)))
    return issue('nginx', '请检查 Nginx 生效配置、监听地址和域名是否冲突。已有站点不会被自动替换。');
  if (step === 'web') {
    if (/ENOTFOUND|EAI_AGAIN/.test(text)) return issue('dns', '域名暂时无法解析，请核对 DNS 是否已经生效。', ['recheckWeb']);
    if (/CERT|TLS|SSL/.test(text)) return issue('tls', 'HTTPS 证书暂未就绪或校验失败，请核对 DNS 和证书签发状态。', ['recheckWeb']);
    return issue('web', '容器已启动，但主入口的健康检查尚未通过。可能仍在启动或受防火墙影响。', ['recheckWeb']);
  }
  if (['install', 'nginxInstall'].includes(step) && /lock.*(?:held|acquire|busy)|could not get lock|dpkg.*lock|another app is currently holding|waiting for process/i.test(text))
    return issue('packageLock', '另一个软件包管理进程仍在运行，等待其释放锁。', ['wait']);
  if (['install', 'nginxInstall'].includes(step) && /unable to locate package|hash sum mismatch|no installation candidate|failed to download metadata|repomd.xml|404 +not found/i.test(text))
    return issue('packages', '软件包索引可能过期或缺少所需包。可以刷新索引后再安装。', ['refreshPackages', 'retry']);
  if (['install', 'compose', 'recheck', 'imagePlatform', 'imageLoad', 'resume'].includes(step) && /cannot connect to the docker daemon|is the docker daemon running|docker\.sock.*(?:refused|no such file)/i.test(text))
    return issue('docker', 'Docker 守护进程没有响应。可以尝试启动已安装的服务。', ['startDocker', 'retry']);
  if (['compose', 'resume'].includes(step) && /unhealthy|healthcheck|did not become healthy|waiting for.*container/i.test(text))
    return issue('health', '容器未在规定时间内通过健康检查。可以等待后再次检查启动状态。', ['wait']);
  if (step === 'imageFetch') {
    if (/超时|HTTP (429|50[234])/.test(text))
      return issue('network', '本机未能下载镜像，可稍后重试或使用带内置镜像的客户端。', ['wait', 'retry']);
    return issue('image', '请检查本机网络、镜像完整性和服务器平台支持。');
  }
  if (step === 'imagePlatform' && /无法识别/.test(text))
    return issue('platform', '未能确认 Docker 所用的平台，已停止上传。');
  if (step === 'imageLoad' && /校验失败|标识不符/.test(text))
    return issue('image', '服务器上的镜像未通过完整性检查，已停止启动。');
  if (['inspect', 'recheck', 'install', 'nginxCheck', 'nginxInstall', 'upload', 'compose', 'imagePlatform', 'imageUpload', 'imageLoad', 'resume'].includes(step) &&
      /timed? ?out|timeout|超时|connection (reset|closed|refused)|temporar(?:y|ily)|unexpected EOF|broken pipe|network is unreachable|failed to fetch|TLS handshake|too many requests|service unavailable|(?:HTTP|status code)[: ]+(429|50[234])/i.test(text))
    return issue('network', '远程连接、软件源或镜像下载暂时不可用。可以短暂等待后重试当前步骤。', ['wait', 'retry']);
  if (['upload', 'imageUpload'].includes(step) && /rsync error|partial transfer|protocol data stream/i.test(text))
    return issue('transfer', '运行文件传输中断。可重新同步到本次暂存目录。', ['retry']);
  return issue('unknown', '没有足够证据确定原因，请查看本机部署日志。为保护已有服务，已停止自动操作。');
}

const refresh = `if command -v apt-get >/dev/null; then ink_admin apt-get update
elif command -v dnf >/dev/null; then ink_admin dnf makecache --refresh
else echo '无法识别包管理器' >&2; exit 1; fi`;

export const repairLabels = {
  startDocker: '启动 Docker 服务',
  refreshPackages: '刷新软件包索引',
  wait: '等待服务恢复',
  recheckWeb: '等待入口就绪后复验',
  retry: '重新执行当前步骤',
};

// 这些操作没有模型提供的参数，不修改登录策略、不删除锁、不重启已有服务。
export async function repair(action, run, sleep, attempt) {
  switch (action) {
    case 'startDocker':
      return run(privilege + 'ink_admin systemctl start docker', 90000);
    case 'refreshPackages':
      return run(privilege + refresh, 180000);
    case 'wait':
    case 'recheckWeb':
      return sleep(5000 * attempt);
    case 'retry':
      return sleep(1200);
    default:
      throw Error('未授权的修复操作');
  }
}
