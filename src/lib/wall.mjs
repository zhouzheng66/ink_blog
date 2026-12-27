// 色号和画布坐标随历史记录保存。新增颜色只在末尾追加。
export const width = 40, height = 28, cooldown = 30_000;
export const colors = [
  ['奶油白', '#fffdf5'], ['柠檬黄', '#ffda44'], ['橘子汽水', '#ff984e'], ['草莓红', '#ef545e'],
  ['樱花粉', '#ff9cb4'], ['丁香紫', '#bb9af8'], ['深海蓝', '#3459d3'], ['墨紫', '#30294e'],
  ['晴空蓝', '#83caff'], ['湖水绿', '#50c9b1'], ['草木绿', '#299366'], ['青柠绿', '#aae172'],
  ['浅蓝', '#ddf3ff'], ['浅绿', '#dff4ae'], ['浅粉', '#ffdae2'], ['薰衣草', '#e1d6fc'],
];

// 版本 0 的场景来自站点原有的小猫。初始插画不计作访客落笔。
export function initialPixels(cat) {
  const grid = Array(width * height).fill(12);
  const stamp = (x, y, rows, ink) => rows.forEach((row, j) => {
    Array.from(row).forEach((key, i) => {
      if (key !== '.') grid[(y + j) * width + x + i] = ink[key];
    });
  });
  const cloud = ['...00...', '..0000..', '.000000.', '00000000'];
  stamp(2, 5, cloud, [0]);
  stamp(23, 3, cloud, [0]);
  stamp(32, 11, cloud, [0]);
  stamp(32, 2, ['...1...', '.1...1.', '..111..', '1.111.1', '..111..', '.1...1.', '...1...'], [0, 1]);
  stamp(11, 3, ['.0.0.', '00000', '.000.', '..0..'], [3]);
  for (let x = 0; x < width; x++) {
    const hill = Math.round(17 + 2.5 * Math.sin((x - 9) / 5));
    const grass = Math.round(22 - Math.sin(x / 10));
    for (let y = hill; y < height; y++) grid[y * width + x] = y < grass ? 13 : 11;
  }
  stamp(12, 7, cat, [0, 7, 5, 4, 1, 9, 8, 0]);
  for (const [x, y, petal] of [[4, 19, 3], [9, 23, 0], [29, 21, 4], [35, 19, 0], [19, 24, 0]]) {
    stamp(x, y, ['.0.', '010', '.0.', '22.'], [petal, 1, 10]);
  }
  for (const x of [0, 7, 15, 24, 33, 38]) stamp(x, 24 + x % 3, ['22'], [0, 1, 10]);
  return grid;
}

// 每次恢复本身也是新版本。沿历史分支回看，保留每格最后一位作者。
export function frameAt(seed, events, revision = events.length) {
  const pixels = seed.slice();
  const owners = new Map();
  let id = revision;
  while (id > 0) {
    const event = events[id - 1];
    if (event.target != null) {
      id = event.target;
      continue;
    }
    if (!owners.has(event.index)) {
      owners.set(event.index, event);
      pixels[event.index] = event.color;
    }
    id--;
  }
  return { pixels, owners };
}
