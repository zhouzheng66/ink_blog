// 为《湖面上，添一叶小船》绘制远山、湖岸和松林。固定随机种子，让每次导出的山脊一致。
import sharp from 'sharp';
let seed = 2585;
const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const fmt = (n) => n.toFixed(2);
let s = '';
const path = (d, c, extra = '') => (s += '<path d="' + d + '" fill="' + c + '" ' + extra + '/>');
const line = (x, y, l, color, opacity = 1, width = 0.7) =>
  path(
    'M' + fmt(x) + ' ' + fmt(y) + 'h' + fmt(l),
    'none',
    'stroke="' + color + '" opacity="' + opacity + '" stroke-width="' + width + '"',
  );

function pine(x, y, h, c) {
  const w = h * (0.097 + rng() * 0.072);
  const lean = (rng() - 0.5) * 0.08 * h;
  const a = (t) => x + lean * (1 - t);
  let d =
    'M' +
    fmt(x - h * 0.01) +
    ' ' +
    fmt(y) +
    'L' +
    fmt(x + lean) +
    ' ' +
    fmt(y - h) +
    ' ' +
    fmt(x + h * 0.01) +
    ' ' +
    fmt(y) +
    'Z';
  let p = (t, r) => fmt(a(t) + r) + ' ' + fmt(y - h + h * t);
  for (let k of [-1, 1]) {
    for (let t = 0.02; t < 0.94; t += 0.025 + rng() * 0.055) {
      const spread = w * (0.12 + t * 0.93) * k * (0.7 + rng() * 0.57);
      const drop = 0.022 + 0.052 * rng();
      d +=
        'M' +
        p(t - 0.025, 0) +
        'L' +
        p(t + drop * 0.55, spread * 0.5) +
        ' ' +
        p(t + drop, spread) +
        ' ' +
        p(t + drop * 0.94, spread * 0.66) +
        ' ' +
        p(t + drop * 1.4, 0.84 * spread) +
        ' ' +
        p(t + drop * 1.12, spread * 0.44) +
        ' ' +
        p(t + drop * 1.7, 0.51 * spread) +
        ' ' +
        p(t + 0.056, 0) +
        'Z';
    }
  }
  path(d, c);
}
function ridge(peaks, color, end, forest = 0) {
  const points = [];
  function divide([x, y], [xx, yy], noise) {
    if (xx - x < 1.8) {
      points.push([x, y]);
      return;
    }
    const m = [(x + xx) / 2, (y + yy) / 2 + (rng() - 0.5) * noise];
    divide([x, y], m, noise * 0.66);
    divide(m, [xx, yy], noise * 0.66);
  }
  peaks.slice(1).forEach((p, i) => divide(peaks[i], p, Math.sqrt(p[0] - peaks[i][0]) * 1.95));
  let d = points.map(([x, y]) => fmt(x) + ' ' + fmt(y)).join(' ');
  path('M' + d + 'L600 ' + end + 'H0Z', color);
  if (forest) {
    for (const [x, y] of points) {
      const h = forest * (0.18 + rng() ** 2);
      if (y < end - 1 && rng() < 0.67)
        path(
          'M' +
            fmt(x - h * 0.19) +
            ' ' +
            fmt(y + 2) +
            'l' +
            fmt(h * 0.19) +
            ' -' +
            fmt(h + 1) +
            ' ' +
            fmt(h * 0.18) +
            ' ' +
            fmt(h + 2) +
            'Z',
          color,
        );
    }
  }
}
s += '<circle cx="362" cy="72" r="35" fill="#e99c68"/>';
for (let i = 0; i < 12; i++)
  line(248 + 100 * rng(), 75 + rng() * 21, 90 * rng() + 40, '#fafaf8', rng() * 0.74, 0.4 + rng() * 2);
ridge(
  [
    [0, 169],
    [125, 121],
    [197, 100],
    [227, 109],
    [296, 68],
    [339, 100],
    [380, 89],
    [436, 70],
    [530, 96],
    [600, 77],
  ],
  '#d6e0d9',
  172,
);
ridge(
  [
    [0, 159],
    [102, 150],
    [179, 129],
    [255, 138],
    [299, 119],
    [374, 106],
    [414, 91],
    [431, 92],
    [487, 54],
    [551, 92],
    [600, 99],
  ],
  '#b7cec4',
  174,
  2,
);
ridge(
  [
    [0, 123],
    [118, 120],
    [196, 145],
    [273, 135],
    [339, 114],
    [396, 132],
    [460, 102],
    [524, 76],
    [600, 99],
  ],
  '#91b3a7',
  174,
  4,
);
s += '<rect y="115" width="600" height="61" fill="url(#mist)"/>';
ridge(
  [
    [0, 151],
    [116, 132],
    [146, 125],
    [222, 150],
    [281, 154],
    [348, 163],
    [438, 150],
    [528, 144],
    [600, 130],
  ],
  '#73988b',
  175,
  7,
);
ridge(
  [
    [0, 180],
    [245, 176],
    [353, 160],
    [429, 132],
    [530, 103],
    [600, 74],
  ],
  '#4f796d',
  179,
  8,
);
s += '<rect y="145" width="600" height="42" fill="url(#mist)"/>';
s += '<rect x="0" y="175" width="600" height="98" fill="url(#lake)"/>';
for (let i = 0; i < 330; i++) {
  const x = rng() * 607,
    y = 174 + rng() * 93;
  line(x, y, rng() * 50 + 6, i % 3 === 0 ? '#7ca296' : '#fafaf8', rng() * 0.64, 0.45 + rng() * 1.28);
}
for (let i = 0; i < 62; i++)
  line(336 + rng() * 36, 176 + rng() * 54, rng() * 26 + 3, '#efb781', rng() * 0.62, 1.4);
ridge(
  [
    [0, 143],
    [68, 139],
    [110, 150],
    [184, 169],
    [219, 173],
    [246, 181],
    [600, 185],
  ],
  '#3c685d',
  183,
  8,
);
for (let i = 0; i < 34; i++) {
  const x = 15 + rng() * 172;
  pine(x, 140 + x * 0.21, 9 + rng() * 23, '#456f61');
}
for (let i = 0; i < 55; i++) {
  const x = 435 + rng() * 198;
  pine(x, 193 - (x - 435) * 0.25, (rng() * 0.24 + 0.11) * (x - 410), '#325c50');
}
path('M360 195Q420 189 440 181T522 156L600 145V198H448Z', '#234f43');
for (let i = 0; i < 49; i++) {
  const x = 398 + rng() * 218;
  pine(x, 195 - (x - 384) * 0.055, (rng() * 0.36 + 0.08) * (x - 390), '#234f43');
}
for (const [x, y, h] of [
  [437, 188, 44],
  [485, 188, 75],
  [501, 190, 53],
  [526, 194, 122],
  [557, 195, 95],
  [572, 196, 136],
  [591, 192, 104],
])
  pine(x, y, h, '#173f37');
path('M385 198L449 188 540 180 600 187V205H486L477 202Z', '#173f37');
for (let i = 0; i < 105; i++) {
  const x = 377 + rng() * 226;
  line(x, 197 + (x - 375) * rng() * 0.21, rng() * 24 + 2, '#295949', rng() * 0.48, 1.21);
}
path('M260 190q24 2 44 -1l-6 5h-32Z', '#244b41');
path('M279 189l2-7 4 1 2 7Z', '#224638');
path('M277 182l6-4 5 4Z', '#a76940');
path('M278 184l18 12', 'none', 'stroke="#2b483e" stroke-width="1.1"');
for (let i = 0; i < 16; i++) line(249 + rng() * 48, 196 + rng() * 8, 4 + 16 * rng(), '#537a6d', 0.48);
for (const [x, y, w, r] of [
  [196, 62, 0.81, -10],
  [218, 48, 1, 8],
  [248, 52, 0.55, -12],
  [239, 34, 0.5, 15],
  [181, 53, 0.41, -16],
]) {
  path(
    'M-10 0 Q-4 -1 0 4 Q3 -1 10 -2 Q3 0 0 7 Q-4 1 -10 0',
    '#204a40',
    'transform="translate(' + x + ' ' + y + ') rotate(' + r + ') scale(' + w + ')"',
  );
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1800" height="810" viewBox="0 0 600 270">
<defs><linearGradient id="mist" x2="0%" y2="100%"><stop stop-color="#fcfcf9" stop-opacity="0"/><stop stop-color="#fcfcf9" stop-opacity=".83" offset="1"/></linearGradient>
<linearGradient id="lake" x2="0%" y2="100%"><stop stop-color="#a8c4bb" stop-opacity=".65"/><stop stop-color="#f4f6ed" stop-opacity="0" offset="1"/></linearGradient></defs>${s}</svg>`;
const { data, info } = await sharp(Buffer.from(svg))
  .ensureAlpha()
  .raw()
  .toBuffer({ resolveWithObject: true });
const clamp = (t) => Math.min(1, Math.max(t, 0));
for (let y = 0; y < info.height; y++)
  for (let x = 0; x < info.width; x++) {
    const idx = (y * info.width + x) * 4;
    const grain = (rng() + rng() - 1) * 21;
    for (let i = 0; i < 3; i++) data[idx + i] = Math.max(0, Math.min(data[idx + i] + grain, 255));
    const t = clamp((x / 3 - 23) / 179) * clamp((600 - x / 3) / 67) * clamp((264 - y / 3) / 51);
    data[idx + 3] *= t * t * (3 - 2 * t);
  }
await sharp(data, { raw: info }).webp({ quality: 91 }).toFile('tools/art/lake.webp');
