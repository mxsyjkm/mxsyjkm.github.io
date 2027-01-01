/* ===========================================================
   15-random-map.js — 随机地图生成（房间 + 走廊 + 随机撤离点）
   =========================================================== */

/* 纯函数伪随机：同一个种子永远生成同一张图，方便预览 / 复现 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickWeighted(R, list) {
  let total = 0;
  for (const it of list) total += it[1];
  let v = R() * total;
  for (const it of list) {
    v -= it[1];
    if (v <= 0) return it[0];
  }
  return list[list.length - 1][0];
}

function roomCenter(r) {
  return { x: Math.floor(r.x + r.w / 2), y: Math.floor(r.y + r.h / 2) };
}

/* 返回一张完整的地图定义（和 data/maps/*.json 同构），直接丢给 buildWorld 用 */
function genRandomMapDef(base, seed) {
  base = base || {};
  const R = (seed == null) ? Math.random : mulberry32(seed >>> 0);
  const W = (base.尺寸 && base.尺寸[0]) || 56;
  const H = (base.尺寸 && base.尺寸[1]) || 56;
  const cfg = base.生成 || {};
  const nMin = (cfg.房间数 && cfg.房间数[0]) || 8;
  const nMax = (cfg.房间数 && cfg.房间数[1]) || 11;
  const target = nMin + Math.floor(R() * Math.max(0, nMax - nMin + 1));

  /* 1. 随机不重叠房间 */
  const rooms = [];
  let guard = 0;
  while (rooms.length < target && guard++ < 500) {
    const rw = 6 + Math.floor(R() * 9);
    const rh = 5 + Math.floor(R() * 7);
    const rx = 2 + Math.floor(R() * Math.max(1, W - 4 - rw));
    const ry = 2 + Math.floor(R() * Math.max(1, H - 4 - rh));
    const r = { x: rx, y: ry, w: rw, h: rh };
    let bad = false;
    for (const o of rooms) {
      if (r.x < o.x + o.w + 2 && r.x + r.w + 2 > o.x &&
          r.y < o.y + o.h + 2 && r.y + r.h + 2 > o.y) { bad = true; break; }
    }
    if (!bad) rooms.push(r);
  }
  /* 极端情况兜底：铺 4 个象限房间，保证每局都有图可打 */
  if (rooms.length < 4) {
    rooms.length = 0;
    const qw = Math.floor(W / 2) - 3, qh = Math.floor(H / 2) - 3;
    rooms.push({ x: 2, y: 2, w: qw, h: qh });
    rooms.push({ x: W - qw - 2, y: 2, w: qw, h: qh });
    rooms.push({ x: 2, y: H - qh - 2, w: qw, h: qh });
    rooms.push({ x: W - qw - 2, y: H - qh - 2, w: qw, h: qh });
  }

  /* 2. 房间按顺序用 L 形 2 格宽走廊连起来 */
  const corridors = [];
  for (let i = 1; i < rooms.length; i++) {
    const a = roomCenter(rooms[i - 1]);
    const b = roomCenter(rooms[i]);
    const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x);
    const y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
    corridors.push({ x: x0, y: a.y, w: x1 - x0 + 1, h: 2 });
    corridors.push({ x: b.x, y: y0, w: 2, h: y1 - y0 + 1 });
  }
  /* 环线：把第一个房间和中间的房间再连一次，避免只有一条主干 */
  if (rooms.length >= 5) {
    const a = roomCenter(rooms[0]);
    const b = roomCenter(rooms[Math.floor(rooms.length / 2)]);
    const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x);
    corridors.push({ x: x0, y: b.y, w: x1 - x0 + 1, h: 2 });
  }

  /* 3. 出生点 / 撤离候选（离出生最远的几个房间，每局随机启用一个） */
  const spawn = roomCenter(rooms[0]);
  const far = rooms.slice(1).map(r => {
    const c = roomCenter(r);
    return { c: c, d: Math.hypot(c.x - spawn.x, c.y - spawn.y) };
  }).sort((p, q) => q.d - p.d);
  const exList = far.slice(0, 3).map(o => ({ x: o.c.x, y: o.c.y, 半径: 1.8 }));
  if (!exList.length) exList.push({ x: W - 4, y: H - 4, 半径: 1.8 });

  /* 4. 箱子：每个房间 1~2 个，尽量放在房间内侧随机格，避开房间中心 */
  const tables = [['loot_common', 60], ['loot_scav', 18], ['loot_weapon', 10], ['loot_soldier', 9], ['loot_locked', 3]];
  const crates = [];
  for (let i = 1; i < rooms.length; i++) {
    const r = rooms[i];
    const c = roomCenter(r);
    const spots = [];
    for (let y = r.y + 1; y < r.y + r.h - 1; y++) {
      for (let x = r.x + 1; x < r.x + r.w - 1; x++) {
        if (x === c.x && y === c.y) continue;
        spots.push({ x: x, y: y });
      }
    }
    for (let k = spots.length - 1; k > 0; k--) {
      const j = Math.floor(R() * (k + 1));
      const t = spots[k]; spots[k] = spots[j]; spots[j] = t;
    }
    const n = 1 + (R() < 0.45 ? 1 : 0);
    for (let k = 0; k < n && k < spots.length; k++) {
      crates.push({ x: spots[k].x, y: spots[k].y, 表: pickWeighted(R, tables) });
    }
  }

  /* 5. 敌人：总数随机，按权重分配兵种 */
  const eMin = (cfg.敌人 && cfg.敌人[0]) || 10;
  const eMax = (cfg.敌人 && cfg.敌人[1]) || 16;
  const total = eMin + Math.floor(R() * Math.max(0, eMax - eMin + 1));
  const pool = [['scav', 58], ['soldier', 26], ['heavy', 9], ['sniper', 7]];
  const counts = {};
  for (let i = 0; i < total; i++) {
    const t = pickWeighted(R, pool);
    counts[t] = (counts[t] || 0) + 1;
  }
  if (!counts.sniper && R() < 0.6) counts.sniper = 1;
  const enemies = [];
  for (const t in counts) enemies.push({ 类型: t, 数量: counts[t] });

  const no = seed != null ? (seed >>> 0) % 1000 : Math.floor(R() * 1000);
  return {
    id: base.id || 'random',
    名称: (base.名称 || '随机区域') + ' #' + String(no).padStart(3, '0'),
    难度: base.难度 || '随机',
    提示: base.提示 || '',
    瓦片: base.瓦片 || 40,
    尺寸: [W, H],
    底色: base.底色 || '#20262e',
    墙色: base.墙色 || '#10151b',
    时长: base.时长 || 330,
    出生: spawn,
    撤离: exList[0],
    撤离点: exList,
    房间: rooms,
    走廊: corridors,
    箱子: crates,
    敌人: enemies,
    随机: true
  };
}
