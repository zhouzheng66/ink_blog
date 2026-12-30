// 发行者离线工具。私钥不参与安装包构建，构建机只需公开验签密钥。
import { createPrivateKey, createPublicKey, generateKeyPairSync, sign } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { checksum, directory } from '../client-update/files.mjs';
import { authenticate, filename, pinnedKey, validateRelease } from '../client-update/feed.mjs';

export function signRelease(release, privateKey) {
  const payload = JSON.stringify(validateRelease(release, release.platform));
  return { payload, signature: sign(null, Buffer.from(payload), privateKey).toString('base64') };
}

async function initialize() {
  const ink = await directory(resolve('.ink'), true);
  const dir = await directory(join(ink, 'update-signing'), true);
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  await writeFile(join(dir, 'private.pem'), privateKey.export({ format: 'pem', type: 'pkcs8' }),
    { flag: 'wx', mode: 0o600 });
  await writeFile('tools/client-update/release.pub', publicKey.export({ format: 'pem', type: 'spki' }), { flag: 'wx' });
  console.log('已生成公钥。请离线备份 .ink/update-signing/private.pem，切勿提交或随包发布。');
}

async function prepare(file, notes) {
  const data = JSON.parse(await readFile(file + '.json', 'utf8'));
  if (basename(file) !== filename(data.platform, data.version) || await checksum(file) !== data.sha256)
    throw Error('更新包和已验收清单不一致');
  const key = createPrivateKey(await readFile(process.env.INK_UPDATE_KEY_FILE || '.ink/update-signing/private.pem'));
  const publicKey = await pinnedKey();
  if (!publicKey.equals(createPublicKey(key))) throw Error('私钥与客户端公钥不匹配');
  data.notes = (await readFile(notes, 'utf8')).trim();
  const signed = signRelease(data, key);
  authenticate(signed, publicKey, data.platform);
  const path = join(resolve(file, '..'), filename(data.platform));
  await writeFile(path, JSON.stringify(signed), { flag: 'wx' });
  console.log('请先发布更新包，再发布已签名的版本清单', path);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === '--init') await initialize();
  else if (process.argv.length === 4) await prepare(process.argv[2], process.argv[3]);
  else throw Error('请指定已验收更新包和更新说明文件');
}
