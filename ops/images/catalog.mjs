export const backendImage = 'node:24-alpine';
// Nginx 只随软件分发。当前入口由宿主机管理，不会启动第二个 Nginx。
export const bundledImages = [backendImage, 'nginx:alpine'];
export const bundledArchitectures = ['amd64', 'arm64'];

const platforms = new Map([
  ['linux/x86_64', 'amd64'], ['linux/amd64', 'amd64'],
  ['linux/aarch64', 'arm64'], ['linux/arm64', 'arm64'],
  ['linux/s390x', 's390x'], ['linux/ppc64le', 'ppc64le'], ['linux/riscv64', 'riscv64'],
]);

export function architecture(platform) {
  const arch = platforms.get(platform);
  if (!arch) throw Error('无法识别服务器 Docker 架构，已停止镜像传输。');
  return arch;
}

export function archiveName(image, arch) {
  if (!bundledImages.includes(image) || architecture('linux/' + arch) !== arch)
    throw Error('不支持的部署镜像或平台。');
  return image.replace(':', '-') + '-linux-' + arch + '.tar';
}
