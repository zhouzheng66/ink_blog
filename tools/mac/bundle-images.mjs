import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createArchive } from '../../ops/images/archive.mjs';
import { bundledArchitectures, bundledImages } from '../../ops/images/catalog.mjs';

if (!process.argv[2]) throw Error('请指定镜像暂存目录。');
const output = resolve(process.argv[2]);
await mkdir(output, { recursive: true });
for (const image of bundledImages) {
  for (const arch of bundledArchitectures) {
    console.log('打包 ' + image + ' · linux/' + arch);
    await createArchive(output, image, arch, console.log);
  }
}
