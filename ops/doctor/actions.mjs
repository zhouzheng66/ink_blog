import { privilege } from '../transport.mjs';
import { repair, repairLabels } from '../recovery.mjs';
import { backendSelector } from './diagnostics.mjs';

// 模型只能提出结构化操作。风险、目标、实际命令和确认文案均由本机决定。
const directories = { wall: '.ink/pixel-wall', assets: 'assets', releases: 'releases', state: 'state', candidates: 'candidates' };
const descriptions = {
  retry: '短暂等待后重试当前步骤',
  wait: '等待 1 到 30 秒，参数 seconds 为整数',
  refreshPackages: '刷新系统软件包索引',
  startDocker: '仅在 Docker 未启动时启动服务，需确认',
  installPackage: '从现有系统软件源补装一个缺失依赖，参数 package 为准确包名，需确认',
  ensureDirectory: '以部署用户创建缺失的博客子目录，参数 directory 可选 wall、assets、releases、state、candidates',
  restartBackend: '仅重启本博客的后端容器，需确认',
};

export function availableActions(step, category) {
  if (step === 'activate' || category === 'space') return {};
  const names = ['retry', 'wait'];
  if (['install', 'recheck', 'nginxInstall', 'nginxCheck', 'compose', 'resume', 'nginxApply', 'imageLoad'].includes(step))
    names.push('refreshPackages', 'installPackage');
  if (['install', 'recheck', 'compose', 'resume', 'imageLoad', 'imagePlatform'].includes(step)) names.push('startDocker');
  if (['compose', 'resume', 'web', 'nginxApply'].includes(step)) names.push('ensureDirectory', 'restartBackend');
  return Object.fromEntries(names.map(name => [name, descriptions[name]]));
}

function exact(value, ...keys) {
  return value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

export function validatePlan(steps, allowed) {
  if (!Array.isArray(steps) || !steps.length || steps.length > 4) return false;
  const seen = new Set();
  return steps.every(item => {
    if (typeof item?.action !== 'string' || !Object.hasOwn(allowed, item.action)) return false;
    const key = JSON.stringify([item.action, item.package, item.directory]);
    if (seen.has(key)) return false;
    seen.add(key);
    switch (item.action) {
      case 'wait': return exact(item, 'action', 'seconds') && Number.isInteger(item.seconds) && item.seconds >= 1 && item.seconds <= 30;
      case 'ensureDirectory': return exact(item, 'action', 'directory') &&
        typeof item.directory === 'string' && Object.hasOwn(directories, item.directory);
      case 'installPackage': return exact(item, 'action', 'package') && typeof item.package === 'string' &&
        /^[a-z0-9][a-z0-9._+-]{0,62}[a-z0-9]$/.test(item.package) && !item.package.includes('..');
      default: return exact(item, 'action') && Object.hasOwn(descriptions, item.action);
    }
  });
}

function install(name) {
  // 禁止模型指定软件源、版本表达式、安装选项或本地文件。
  return `export LC_ALL=C
if command -v apt-get >/dev/null; then
  apt-cache show --no-all-versions ${name} 2>/dev/null | grep -Fxq 'Package: ${name}' || exit 1
  plan=$(ink_admin apt-get -s --no-remove --no-upgrade --no-install-recommends install ${name}) || exit 1
  printf '%s\\n' "$plan" | grep -Eq '^0 upgraded, [0-9]+ newly installed, 0 to remove( |\\.)' || exit 1
  ink_admin env NEEDRESTART_MODE=l DEBIAN_FRONTEND=noninteractive apt-get -y --no-remove --no-upgrade --no-install-recommends install ${name}
elif command -v dnf >/dev/null; then
  existing=$(rpm -qa --qf '%{NAME},') || exit 1
  test -n "$existing" || exit 1
  ink_admin dnf -y --exclude="\${existing%,}" --setopt=install_weak_deps=False --setopt=obsoletes=False install ${name}
else exit 1; fi`;
}

function directory(config, key) {
  const paths = key === 'wall' ? ['.ink', directories.wall] : [directories[key]];
  return `set -e
cd '${config.dir}'
test "$(pwd -P)" = '${config.dir}'
test ! -L .ink-runtime && test "$(cat .ink-runtime/gateway)" = nginx-v1 || exit 1
for path in ${paths.join(' ')}; do
  test ! -L "$path"
  if test ! -d "$path"; then mkdir -m 0755 -- "$path"; fi
done`;
}

export function describe(item) {
  switch (item.action) {
    case 'wait': return { label: '等待 ' + item.seconds + ' 秒' };
    case 'installPackage': return {
      label: '安装系统软件包 ' + item.package,
      risk: '将使用管理员权限安装该软件包及其依赖，可能运行安装脚本并新增系统服务。',
    };
    case 'ensureDirectory': return { label: '补建博客目录 ' + directories[item.directory] };
    case 'startDocker': return { label: repairLabels.startDocker, risk: '启动 Docker 可能同时拉起其他配置了自动启动的容器。' };
    case 'restartBackend': return { label: '重启本博客的后端容器', risk: '博客和像素墙会短暂中断，不重启 Docker 或其他站点。' };
    default: return { label: repairLabels[item.action] };
  }
}

export async function executeAction(item, { config, run, sleep, attempt }) {
  const privateRun = (command, timeout) => run(privilege + '# ink-repair:' + item.action + '\n' + command, timeout, true);
  switch (item.action) {
    case 'wait': return sleep(item.seconds * 1000);
    case 'ensureDirectory': return privateRun(directory(config, item.directory), 15000);
    case 'installPackage': return privateRun(install(item.package), 300000);
    case 'restartBackend': return privateRun(backendSelector(config) + '\nink_docker restart --time 15 "$container"', 60000);
    default: return repair(item.action, run, sleep, attempt);
  }
}
