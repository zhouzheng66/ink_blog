import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compose, copyArgs, privilege } from '../transport.mjs';
import { architecture, backendImage } from './catalog.mjs';
import { localArchive } from './archive.mjs';

// 拉取与启动位于同一次 SSH 会话。用明确的标记区分镜像拉取失败与 SSH、端口及健康检查错误。
const pull = `if ! ink_docker image inspect ${backendImage} >/dev/null 2>&1; then
  if ! ink_docker pull ${backendImage} >&2; then
    echo '服务器拉取镜像失败' >&2
    exit 1
  fi
fi
`;

function pullFailed(error) {
  const text = error.message;
  if (error.fingerprint || /no space left|disk quota|permission denied|cannot connect to the docker daemon|docker\.sock|管理员权限|指纹|登录失败/i.test(text)) return false;
  return text.includes('服务器拉取镜像失败') ||
    (text.includes(backendImage) && /failed to resolve reference|failed to pull|error pulling image/i.test(text));
}

async function transfer({ host, dir }, { run, execute, step, log, images }) {
  const folder = await mkdtemp(join(tmpdir(), 'ink-image-'));
  let staging;
  try {
    const arch = await step('imagePlatform', async () => {
      const platform = await run(privilege + "ink_docker info --format '{{.OSType}}/{{.Architecture}}'");
      return architecture(platform);
    });
    log('服务器镜像平台 · linux/' + arch);
    const archive = await step('imageFetch', () => localArchive(folder, backendImage, arch, log, images));
    await step('imageUpload', async () => {
      if (!staging) {
        const name = await run('cd ' + dir + ' && mktemp -d .image-XXXXXXXX');
        if (!/^\.image-[A-Za-z0-9]{8}$/.test(name)) throw Error('创建镜像暂存目录失败。');
        staging = dir + '/' + name;
      }
      await execute('rsync', [...copyArgs, '--partial', '--progress', '--checksum',
        archive.path, host + ':' + staging + '/image.tar'], { timeout: 900000, maxBuffer: 8 * 1024 * 1024 });
    });
    await step('imageLoad', async () => {
      const file = staging + '/image.tar';
      // 经典 Docker 镜像存储返回配置摘要，containerd 存储可返回清单摘要。
      await run(privilege + `set -e
printf '%s  %s\\n' '${archive.sha256}' '${file}' | sha256sum -c - >/dev/null || { echo '上传镜像校验失败' >&2; exit 1; }
ink_docker image load --input '${file}'
loaded=$(ink_docker image inspect --format '{{.Os}}/{{.Architecture}} {{.Id}}' ${backendImage})
test "$loaded" = 'linux/${arch} ${archive.id}' || test "$loaded" = 'linux/${arch} ${archive.manifest}' ||
  { echo '导入的镜像架构或标识不符' >&2; exit 1; }`, 300000);
    });
  } finally {
    if (staging) await run('rm -rf -- ' + staging).catch(() => log('镜像暂存目录未清理，请检查部署目录。'));
    await rm(folder, { recursive: true, force: true });
  }
}

export async function startBackend(target, context) {
  const { step, run, log } = context;
  const launch = prepare => run(privilege + 'cd ' + target.dir + ' || exit 1\n' + prepare +
    compose + ' up -d --no-recreate --pull never --wait --wait-timeout 90', 300000);
  const needsImage = await step('compose', async () => {
    try {
      await launch(pull);
      return false;
    } catch (error) {
      if (!pullFailed(error)) throw error;
      log('服务器拉取镜像失败，切换到本机提供 ' + backendImage);
      return true;
    }
  });
  if (!needsImage) return;
  await transfer(target, context);
  await step('resume', () => launch(''));
}
