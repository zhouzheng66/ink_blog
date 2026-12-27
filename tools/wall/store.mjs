import { DatabaseSync } from 'node:sqlite';
import { colors, width, height, cooldown } from '../../src/lib/wall.mjs';

export class WallError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

// 每次请求在单个本地服务内同步完成校验和落盘。公开历史不包含访客标识。
export function wallStore(path, seed, clock = Date.now) {
  const db = new DatabaseSync(path);
  db.exec(`
    CREATE TABLE IF NOT EXISTS wall (
      id INTEGER PRIMARY KEY, at INTEGER NOT NULL, visitor TEXT, nick TEXT,
      pos INTEGER, color INTEGER, target INTEGER
    );
    CREATE INDEX IF NOT EXISTS wall_visitor ON wall(visitor, at);
    CREATE TABLE IF NOT EXISTS config (id INTEGER PRIMARY KEY, paused INTEGER, seed TEXT);
  `);
  db.prepare('INSERT OR IGNORE INTO config VALUES(1,0,?)').run(JSON.stringify(seed));
  const cfg = db.prepare('SELECT * FROM config WHERE id=1').get();
  const initial = JSON.parse(cfg.seed);
  let paused = Boolean(cfg.paused);
  const read = db.prepare('SELECT id,at,nick,pos AS "index",color,target FROM wall WHERE id>? ORDER BY id');
  const latest = db.prepare('SELECT max(at) AS at FROM wall WHERE visitor=?');
  const add = db.prepare('INSERT INTO wall(at,visitor,nick,pos,color,target) VALUES(?,?,?,?,?,?)');
  const log = read.all(0);
  const nextAt = visitor => (latest.get(visitor).at ?? -cooldown) + cooldown;
  function state(visitor, since = 0) {
    const reset = !Number.isSafeInteger(since) || since < 1 || since > log.length;
    return {
      seed: reset ? initial : undefined, events: reset ? log.slice() : log.slice(since),
      now: clock(), nextAt: nextAt(visitor), paused, version: log.length,
    };
  }
  function currentColor(index) {
    let id = log.length;
    while (id) {
      const row = log[id - 1];
      if (row.index === index) return row.color;
      id = row.target ?? id - 1;
    }
    return initial[index];
  }
  function place(visitor, { index, color, nick, previous }) {
    if (paused) throw new WallError('博主暂时关闭了落笔，仍可查看历史。', 423);
    if (!Number.isInteger(index) || index < 0 || index >= width * height ||
        !Number.isInteger(color) || !colors[color]) throw new WallError('请选择有效的格子和颜色。');
    if (typeof nick !== 'string' || Array.from(nick.trim()).length > 12 || /[\p{Cc}\p{Cf}<>]/u.test(nick))
      throw new WallError('昵称最多 12 个字，请去掉特殊控制字符或尖括号。');
    const now = clock();
    if (now < nextAt(visitor)) throw new WallError('请等倒计时结束后再落笔。', 429);
    const old = currentColor(index);
    if (old !== previous) throw new WallError('这格刚刚被改过，请重新选择。', 409);
    if (old === color) throw new WallError('这格已经是这个颜色了。');
    const name = nick.trim() || '匿名访客';
    const id = Number(add.run(now, visitor, name, index, color, null).lastInsertRowid);
    log.push({ id, at: now, nick: name, index, color, target: null });
    return id;
  }
  function manage({ target, version, pause }) {
    if (version !== log.length) throw new WallError('墙上有新变化，请刷新再确认。', 409);
    if (typeof pause === 'boolean') {
      db.prepare('UPDATE config SET paused=? WHERE id=1').run(Number(pause));
      paused = pause;
      return;
    }
    if (!Number.isSafeInteger(target) || target < 0 || target >= version)
      throw new WallError('请选择过去的版本。');
    const at = clock();
    const id = Number(add.run(at, null, null, null, null, target).lastInsertRowid);
    log.push({ id, at, target, index: null, color: null, nick: null });
  }
  return { state, place, manage, close: () => db.close() };
}
