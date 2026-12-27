// 每次拎起单独计数。只记录越过有效距离的行程，和浏览器上报多少个移动事件无关。
/** @param {number} width 人物在页面上的宽度，单位为 CSS 像素。 */
export function createShakeDetector(width) {
  const distance = Math.max(26, Math.min(44, width * .17));
  let peak = { x: 0, y: 0 };
  let direction = 0;
  /** @type {number[]} */
  let strokes = [];

  /** @param {{ x: number, y: number }} point 相对按下位置的位移
   *  @param {number} now 毫秒时间戳 */
  return function detect(point, now) {
    const dx = point.x - peak.x;
    const dy = point.y - peak.y;
    const next = Math.sign(dx);

    if (Math.abs(dy) > Math.max(distance, Math.abs(dx))) {
      peak = point;
      direction = 0;
      strokes = [];
      return false;
    }
    // 继续沿原方向走只更新最远点。反向时从最远点量，略过手指的小幅抖动。
    if (next === direction) {
      if (next !== 0) peak = point;
      return false;
    }
    // 从中间起手时第一段只有半程，之后每次换向都要走满一段。
    if (Math.abs(dx) < (direction ? distance : distance / 2) || Math.abs(dx) < Math.abs(dy)) return false;
    peak = point;
    direction = next;
    if (strokes.length && now - strokes[strokes.length - 1] > 520) strokes = [];
    strokes = strokes.filter(time => now - time <= 1400);
    strokes.push(now);
    return strokes.length >= 4;
  };
}
