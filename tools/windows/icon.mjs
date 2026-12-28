import { readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

// 使用博客现有标志，ICO 内的每个尺寸单独从矢量图渲染。
const source = await readFile(new URL('../../public/mark.svg', import.meta.url));
const sizes = [16, 32, 48, 64, 128, 256];
const header = Buffer.alloc(6 + sizes.length * 16);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
const images = [];
let offset = header.length;
for (const [index, size] of sizes.entries()) {
  const png = await sharp(source, { density: 512 }).resize(size, size).png().toBuffer();
  const entry = 6 + 16 * index;
  header[entry] = header[entry + 1] = size % 256;
  header.writeUInt16LE(1, entry + 4);
  header.writeUInt16LE(32, entry + 6);
  header.writeUInt32LE(png.length, entry + 8);
  header.writeUInt32LE(offset, entry + 12);
  images.push(png);
  offset += png.length;
}
await writeFile(process.argv[2], Buffer.concat([header, ...images]));
