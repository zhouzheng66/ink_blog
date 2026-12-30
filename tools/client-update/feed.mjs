// 更新器启动时服务依赖可能尚未就位，整个目录只使用 Node 内置模块。
import { createHash, createPublicKey, verify } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export const target = process.platform + '-' + process.arch;
export const platforms = ['darwin-arm64', 'win32-x64'];
export const channels = [
  'https://github.com/zhouzheng66/ink_blog/releases/download/desktop-updates/',
  'https://gitee.com/zhou-zheng20040102/ink_blog/releases/download/desktop-updates/',
];
export const filename = (platform, version) => 'Ink-Blog-' + platform + (version ? '-v' + version + '.ink.gz' : '.json');
export const versionOK = value => typeof value === 'string' && /^(0|[1-9]\d{0,7})(\.(0|[1-9]\d{0,7})){2}$/.test(value);

export function newer(version, current) {
  if (!versionOK(version) || !versionOK(current)) throw Error('软件版本格式有误');
  const parts = current.split('.').map(Number);
  const delta = version.split('.').map((n, i) => Number(n) - parts[i]);
  return (delta.find(Boolean) ?? 0) > 0;
}

export async function pinnedKey() {
  const raw = await readFile(new URL('./release.pub', import.meta.url), 'utf8');
  const key = createPublicKey(raw);
  if (key.asymmetricKeyType !== 'ed25519') throw Error('更新公钥无效');
  return key;
}

export function validateRelease(data, platform, now = Date.now()) {
  if (!platforms.includes(platform) || data?.platform !== platform || data.product !== 'ink-blog' ||
      data.protocol !== 1 || !versionOK(data.version) || !Number.isSafeInteger(data.size) ||
      data.size <= 0 || data.size > 512 * 1024 * 1024 || !/^[0-9a-f]{64}$/.test(data.sha256) ||
      typeof data.notes !== 'string' || data.notes.length > 3000 ||
      !Number.isSafeInteger(data.expires) || data.expires <= now)
    throw Error('更新清单与本机不匹配或已经过期');
  return data;
}

export function authenticate(envelope, key, platform = target) {
  const { payload, signature } = envelope ?? {};
  if (typeof payload !== 'string' || typeof signature !== 'string' ||
      !verify(null, Buffer.from(payload), key, Buffer.from(signature, 'base64')))
    throw Error('更新签名校验失败，已拒绝安装');
  return validateRelease(JSON.parse(payload), platform);
}

async function download(url, request, timeout) {
  const signal = AbortSignal.timeout(timeout);
  for (let i = 0; i < 5; i++) {
    if (!url.startsWith('https://')) throw Error('更新地址必须使用 HTTPS');
    const res = await request(url, { signal, redirect: 'manual', credentials: 'omit' });
    if (res.status === 200 && res.body) return res;
    await res.body?.cancel();
    if (![301, 302, 303, 307, 308].includes(res.status) || !res.headers.has('location'))
      throw Error('更新源暂不可用');
    url = new URL(res.headers.get('location'), url).href;
  }
  throw Error('更新地址重定向过多');
}

export async function checkRelease(key, platform = target, request = fetch) {
  let error;
  for (const base of channels) {
    try {
      const res = await download(base + filename(platform), request, 10000);
      const chunks = [];
      let size = 0;
      for await (const chunk of res.body) {
        size += chunk.length;
        if (size > 32768) throw Error('更新清单过大');
        chunks.push(chunk);
      }
      const envelope = JSON.parse(Buffer.concat(chunks).toString());
      return { envelope, release: authenticate(envelope, key, platform) };
    } catch (e) { error ??= e; }
  }
  throw Error('暂时无法取得有效的更新清单，当前版本可继续使用。', { cause: error });
}

// 两个镜像必须提供同一份已确认的文件。写入一次性目录，未通过校验的文件不会解包。
export async function downloadPackage(release, dest, progress, request = fetch) {
  const name = filename(release.platform, release.version);
  let error;
  for (const base of channels) {
    const file = dest + '-' + channels.indexOf(base);
    let created = false;
    try {
      const res = await download(base + name, request, 600000);
      const hash = createHash('sha256');
      let size = 0;
      const meter = new Transform({
        transform(chunk, _, next) {
          size += chunk.length;
          if (size > release.size) return next(Error('更新包过大'));
          hash.update(chunk);
          progress(Math.floor(100 * size / release.size));
          next(null, chunk);
        },
      });
      const output = createWriteStream(file, { flags: 'wx', mode: 0o600 });
      output.once('open', () => { created = true; });
      await pipeline(res.body, meter, output);
      if (size !== release.size || hash.digest('hex') !== release.sha256) throw Error('更新包校验失败');
      return file;
    } catch (e) {
      error ??= e;
      if (created) await rm(file, { force: true }).catch(() => {});
    }
  }
  throw Error('更新包下载或完整性校验失败，未安装。', { cause: error });
}
