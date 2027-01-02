/* ===========================================================
   30-raid.js — 进图行动：地图 / 双摇杆+键鼠 / 敌人 / 搜刮 / 撤离
   =========================================================== */

const Raid = {
  on: false, paused: false, world: null, raf: 0, last: 0,
  nearCrate: null, panel: null,
  input: { move: { x: 0, y: 0 }, aim: { x: 1, y: 0 }, firing: false, mouseFire: false },
  sticks: {}, keys: {}, mouse: { on: false, x: 0, y: 0 },
  cv: null, ctx: null, dpr: 1, cw: 0, ch: 0, cvBound: false, kbBound: false
};

const PLAYER_SPEED = 172;
const PICK_RANGE = 82;
const EXTRACT_TIME = 3.0;
const RELOAD_TIME = 1.6;
const PICKUP_RANGE = 42;
const MINI_W = 104;
/* 后坐力：每发累积的角度（度），连射时转成额外散布，停火后自动恢复 */
const RECOIL_MAX = 8;
const RECOIL_SPREAD = 0.5;
const RECOIL_DECAY = 7;

/* 夜战：地图可标 夜间:true，局内强制关小地图；头盔带 夜视 才能看清 */
function isNightMap(w) {
  return !!(w && w.def && w.def.夜间);
}
function hasNightVision() {
  const id = Save.data && Save.data.equipped ? Save.data.equipped.helmet : null;
  const d = id ? Items[id] : null;
  return !!(d && d.夜视);
}
function shouldShowMinimap(w) {
  return !!Settings().小地图 && !isNightMap(w);
}
/* 玩家减伤：护甲和头盔分别按乘法叠加 */
function playerDamageReduction() {
  const eq = (Save.data && Save.data.equipped) || {};
  let keep = 1;
  for (const key of ['armor', 'helmet']) {
    const d = eq[key] ? Items[eq[key]] : null;
    if (d && typeof d.减伤 === 'number' && d.减伤 > 0) {
      keep *= 1 - clamp(d.减伤, 0, 0.85);
    }
  }
  return clamp(1 - keep, 0, 0.9);
}

function shade(hex, k) {
  let h = (hex || '#222222').replace('#', '');
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const n = parseInt(h, 16) || 0;
  const r = clamp(Math.round(((n >> 16) & 255) * k), 0, 255);
  const g = clamp(Math.round(((n >> 8) & 255) * k), 0, 255);
  const b = clamp(Math.round((n & 255) * k), 0, 255);
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
}

/* ---------------- 建图 ---------------- */
function buildWorld(def) {
  const W = def.尺寸[0], H = def.尺寸[1], T = def.瓦片 || 40;
  const solid = new Uint8Array(W * H).fill(1);
  const paint = (r, v) => {
    for (let y = r.y; y < r.y + r.h; y++) {
      for (let x = r.x; x < r.x + r.w; x++) {
        if (x >= 0 && y >= 0 && x < W && y < H) solid[y * W + x] = v;
      }
    }
  };
  (def.房间 || []).forEach(r => paint(r, 0));
  (def.走廊 || []).forEach(r => paint(r, 0));
  (def.墙 || []).forEach(r => paint(r, 1));

  const w = {
    def: def, W: W, H: H, T: T, solid: solid,
    floorA: def.底色 || '#232a33',
    floorB: shade(def.底色 || '#232a33', 1.12),
    wall: def.墙色 || '#12161c',
    bullets: [], enemies: [], crates: [], floaters: [], fx: [], ground: [],
    grenades: [], blasts: [],
    locks: [],
    time: def.时长 || 240, kills: 0, prog: 0, hurt: 0, cd: 0, muzzle: 0, over: false,
    recoil: 0, shake: 0,
    gun: {}, mag: 0, magCap: 1, cal: '', reloading: 0, noAmmo: 0,
    magQ: [], healing: null,
    player: {
      x: (def.出生.x + 0.5) * T, y: (def.出生.y + 0.5) * T, r: 13,
      hp: 100, maxhp: 100, ang: 0, walk: 0
    }
  };
  /* 撤离点随机：地图配了 撤离点 就在里面随机启用一个；老数据回退到单个 撤离 */
  const exList = (Array.isArray(def.撤离点) && def.撤离点.length)
    ? def.撤离点
    : (def.撤离 ? [def.撤离] : [{ x: def.出生.x, y: def.出生.y, 半径: 1.6 }]);
  const exPick = exList[randInt(0, exList.length - 1)];
  w.extractCandidates = exList.map(e => ({
    x: (e.x + 0.5) * T, y: (e.y + 0.5) * T, r: (e.半径 || 1.6) * T
  }));
  w.extract = {
    x: (exPick.x + 0.5) * T, y: (exPick.y + 0.5) * T,
    r: (exPick.半径 || 1.6) * T
  };

  for (const c of (def.箱子 || [])) {
    w.crates.push({ x: (c.x + 0.5) * T, y: (c.y + 0.5) * T, kind: 'crate', 表: c.表 || 'loot_common', grid: null });
  }
  for (const lk of (def.锁门 || [])) {
    const r = lk.门 || { x: 0, y: 0, w: 0, h: 0 };
    for (let y = r.y; y < r.y + r.h; y++) {
      for (let x = r.x; x < r.x + r.w; x++) {
        if (x >= 0 && y >= 0 && x < W && y < H) solid[y * W + x] = 1;
      }
    }
    w.locks.push({
      id: lk.id || (def.id + '_lock' + w.locks.length),
      name: lk.名称 || '上锁的房间',
      keyId: lk.钥匙 || '',
      rect: { x: r.x, y: r.y, w: r.w, h: r.h },
      opened: false
    });
  }
  spawnEnemies(w);
  w.mini = buildMini(w);
  return w;
}

/* 小地图底图：一像素一格，画一次 */
function buildMini(w) {
  let c;
  try { c = document.createElement('canvas'); } catch (e) { return null; }
  c.width = w.W; c.height = w.H;
  const g = c.getContext ? c.getContext('2d') : null;
  if (!g) return null;
  g.fillStyle = '#39414f';
  g.fillRect(0, 0, w.W, w.H);
  g.fillStyle = '#0b0e13';
  for (let y = 0; y < w.H; y++) {
    for (let x = 0; x < w.W; x++) {
      if (w.solid[y * w.W + x]) g.fillRect(x, y, 1, 1);
    }
  }
  return c;
}

function circleHitsSolid(w, x, y, r) {
  const T = w.T;
  const x0 = Math.floor((x - r) / T), x1 = Math.floor((x + r) / T);
  const y0 = Math.floor((y - r) / T), y1 = Math.floor((y + r) / T);
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      if (tx < 0 || ty < 0 || tx >= w.W || ty >= w.H) return true;
      if (!w.solid[ty * w.W + tx]) continue;
      const rx0 = tx * T, ry0 = ty * T;
      const nx = clamp(x, rx0, rx0 + T), ny = clamp(y, ry0, ry0 + T);
      if ((nx - x) * (nx - x) + (ny - y) * (ny - y) < r * r) return true;
    }
  }
  return false;
}
function isSolidAt(w, x, y) {
  const tx = Math.floor(x / w.T), ty = Math.floor(y / w.T);
  if (tx < 0 || ty < 0 || tx >= w.W || ty >= w.H) return true;
  return !!w.solid[ty * w.W + tx];
}
/* 两点之间有没有墙挡着（狙击手开火 / 红线用） */
function lineClear(w, x1, y1, x2, y2) {
  const d = distXY(x1, y1, x2, y2);
  const steps = Math.max(1, Math.ceil(d / 12));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (isSolidAt(w, x1 + (x2 - x1) * t, y1 + (y2 - y1) * t)) return false;
  }
  return true;
}
function moveEnt(w, e, dx, dy) {
  if (dx && !circleHitsSolid(w, e.x + dx, e.y, e.r)) e.x += dx;
  if (dy && !circleHitsSolid(w, e.x, e.y + dy, e.r)) e.y += dy;
}
function randomFloorTile(w, minDist) {
  const p = w.player;
  for (let i = 0; i < 800; i++) {
    const tx = randInt(1, w.W - 2), ty = randInt(1, w.H - 2);
    if (w.solid[ty * w.W + tx]) continue;
    const x = (tx + 0.5) * w.T, y = (ty + 0.5) * w.T;
    if (minDist && distXY(x, y, p.x, p.y) < minDist) continue;
    return { x: x, y: y };
  }
  return { x: p.x + 200, y: p.y };
}

function spawnEnemies(w) {
  for (const e of (w.def.敌人 || [])) {
    const def = Enemies[e.类型];
    if (!def) continue;
    for (let i = 0; i < (e.数量 || 0); i++) {
      const pos = randomFloorTile(w, 460);
      w.enemies.push({
        def: def, x: pos.x, y: pos.y, r: def.体型 || 12, hp: def.血量, maxhp: def.血量,
        ang: 0, cd: rand(0, 0.8), t: rand(0, 1.5), dir: rand(0, 6.28),
        moving: false, alert: false, hurt: 0, walk: 0, aiming: 0, burn: 0, burnDps: 0,
        armor: (typeof def.护甲 === 'number' ? def.护甲 : 0),
        maxArmor: (typeof def.护甲 === 'number' ? def.护甲 : 0)
      });
    }
  }
}

/* ---------------- 开始 / 结束 ---------------- */
function startRaid(mapId) {
  const base = Maps[mapId];
  if (!base) return toast('地图不存在');
  const need = mapRequireLevel(base);
  if (levelNumber() < need) return toast('等级不足，Lv.' + need + ' 解锁 ' + base.名称);
  /* 随机地图：每局现场生成一张新的（房间 / 箱子 / 敌人 / 撤离点都随机） */
  const def = base.随机生成 ? genRandomMapDef(base) : base;
  if (!activeGunId()) return toast('先装备一把武器再出发');
  App.selected = null;
  App.page = 'home';
  Raid.world = buildWorld(def);
  const w0 = Raid.world;
  Raid.on = true;
  Raid.paused = false;
  Raid.nearCrate = null;
  Raid.nearDoor = null;
  Raid.panel = null;
  Raid.input = { move: { x: 0, y: 0 }, aim: { x: 1, y: 0 }, firing: false, mouseFire: false };
  Raid.sticks = {};
  Raid.keys = {};
  Raid.mouse.on = false;
  Save.data.stats.raids++;
  syncRaidGun();
  w0.reloading = 0;

  $('#shelter').classList.add('hidden');
  $('#raid').classList.remove('hidden');
  $('#overlay').classList.add('hidden');
  $('#overlay').innerHTML = '';
  Grids.loot = null;
  buildHud();
  setupCanvas();
  setupKeyboard();
  resizeCanvas();
  renderActions();
  Raid.last = performance.now();
  Raid.raf = requestAnimationFrame(raidLoop);
  if (isNightMap(w0) && !hasNightVision()) {
    toast('夜战：小地图失效，装备夜视仪才能看清');
  }
}

function resizeCanvas() {
  const cv = Raid.cv;
  if (!cv) return;
  const q = Settings().画质;
  const cap = q === '低' ? 1 : (q === '中' ? 1.5 : 2);
  const dpr = Math.min(window.devicePixelRatio || 1, cap);
  Raid.cw = cv.clientWidth || window.innerWidth;
  Raid.ch = cv.clientHeight || window.innerHeight;
  cv.width = Math.floor(Raid.cw * dpr);
  cv.height = Math.floor(Raid.ch * dpr);
  Raid.dpr = dpr;
}

function raidLoop(ts) {
  if (!Raid.on) return;
  const dt = Math.min(0.05, Math.max(0, (ts - Raid.last) / 1000));
  Raid.last = ts;
  if (!Raid.paused && Raid.world && !Raid.world.over) updRaid(dt);
  drawRaid();
  updateHud();
  if (Raid.on) Raid.raf = requestAnimationFrame(raidLoop);
}

function raidExpGain(w, kind, value) {
  let xp = 10 + Math.max(0, w.kills || 0) * 5;
  if (kind === 'extract') xp += 25 + Math.min(150, Math.floor((value || 0) / 400));
  return xp;
}

function endRaid(kind) {
  const w = Raid.world;
  if (!w || w.over) return;
  w.over = true;
  Raid.paused = true;
  if (Raid.raf) cancelAnimationFrame(Raid.raf);
  Raid.raf = 0;
  const s = Save.data.stats;
  s.kills += w.kills;
  saveRaidGunMag();
  const lines = [];
  const elapsed = Math.max(0, Math.round((w.def.时长 || 240) - Math.max(0, w.time)));
  let title = '', sub = '', worth = 0;

  if (kind === 'extract') {
    s.extracts++;
    const v = Grids.bag.items.reduce((a, it) => a + itemPrice(it), 0);
    const pv = Grids.pouch ? Grids.pouch.items.reduce((a, it) => a + itemPrice(it), 0) : 0;
    worth = v + pv;
    pushHistory({
      时间: Date.now(), 地图: w.def.名称 || '未知区域', 结果: '撤离成功',
      击杀: w.kills, 用时: elapsed, 价值: worth,
      件数: Grids.bag.items.length + (Grids.pouch ? Grids.pouch.items.length : 0)
    });
    lines.push(`<div class="up">撤离成功，击杀 ${w.kills} 人，带回 ${Grids.bag.items.length} 件物资</div>`);
    lines.push(`<div>本次物资估值 ${money(worth)}</div>`);
    title = '撤离成功';
    sub = '安全回到避难所，东西都在背包里。';
  } else {
    s.deaths++;
    const lost = Grids.bag.items.slice();
    if (Grids.pouch) lost.push.apply(lost, Grids.pouch.items);
    Grids.bag.items = [];
    if (Grids.pouch) Grids.pouch.items = [];
    worth = lost.reduce((a, it) => a + itemPrice(it), 0);
    if (lost.length) {
      lines.push(`<div class="down">丢失了 ${lost.length} 件物品：</div>`);
      for (const it of lost.slice(0, 14)) lines.push(`<div>· ${itemDef(it.id).图标} ${itemDef(it.id).名称}</div>`);
    } else {
      lines.push('<div>背包本来就是空的，损失不大。</div>');
    }
    if (Grids.safe && Grids.safe.items.length) {
      lines.push(`<div class="up">保险箱里的 ${Grids.safe.items.length} 件物品保住了。</div>`);
    }
    pushHistory({
      时间: Date.now(), 地图: w.def.名称 || '未知区域',
      结果: kind === 'timeout' ? '超时' : (kind === 'abandon' ? '主动放弃' : '阵亡'),
      击杀: w.kills, 用时: elapsed,
      价值: worth, 件数: lost.length
    });
    title = kind === 'timeout' ? '撤离超时' : (kind === 'abandon' ? '放弃行动' : '阵亡');
    sub = '人栽在这里了，背包里的东西全没了。仓库里的资产是安全的。';
  }

  /* 等级经验：出勤 + 击杀 + 撤离带回 */
  const xp = raidExpGain(w, kind, worth);
  const lv = addLevelExp(xp);
  if (lv.before >= MAX_LEVEL) {
    lines.push('<div class="up">已满级 Lv.' + MAX_LEVEL + '，经验不再累积</div>');
  } else {
    lines.push('<div class="up">经验 +' + xp + ' · Lv.' + lv.after +
      (lv.after > lv.before ? '（升级！）' : '') + '</div>');
    for (const u of lv.unlocked) {
      lines.push(`<div class="up">🎉 新解锁：${u.类型}「${u.名称}」（Lv.${u.等级}）</div>`);
    }
    if (lv.maxed) lines.push('<div class="up">已达到当前满级 Lv.' + MAX_LEVEL + '</div>');
  }

  /* 联络人任务：一局结算一次 */
  const finished = advanceContacts({
    出勤: 1,
    击杀: w.kills || 0,
    撤离: kind === 'extract' ? 1 : 0,
    带出价值: kind === 'extract' ? worth : 0
  });
  for (const f of finished) {
    lines.push(`<div class="up">联络人任务可领取：${f.联系} · ${f.名称}（去「联络人」页领取好感）</div>`);
  }

  showResult(title, sub, lines);
  syncAndSave();
}

function leaveRaid() {
  Raid.on = false;
  Raid.world = null;
  Raid.paused = false;
  Raid.nearCrate = null;
  Raid.nearDoor = null;
  Raid.panel = null;
  Grids.loot = null;
  if (Raid.raf) cancelAnimationFrame(Raid.raf);
  Raid.raf = 0;
  $('#overlay').classList.add('hidden');
  $('#overlay').innerHTML = '';
  $('#raid').classList.add('hidden');
  $('#shelter').classList.remove('hidden');
  App.selected = null;
  renderShelter();
  renderActions();
  syncAndSave();
}

function showResult(title, sub, lines) {
  const ov = $('#overlay');
  ov.innerHTML = '';
  ov.classList.remove('hidden');
  const box = el('div', 'result');
  box.innerHTML = `<h1>${title}</h1><div class="sub">${sub}</div>` +
    (lines && lines.length ? `<div class="list">${lines.join('')}</div>` : '');
  const b = el('button', 'btn primary', '返回避难所');
  b.onclick = () => leaveRaid();
  box.appendChild(b);
  ov.appendChild(box);
}

/* ---------------- 更新 ---------------- */
function keyMove() {
  const k = Raid.keys || {};
  const x = (k[actionKey('右')] || k['arrowright'] ? 1 : 0) - (k[actionKey('左')] || k['arrowleft'] ? 1 : 0);
  const y = (k[actionKey('下')] || k['arrowdown'] ? 1 : 0) - (k[actionKey('上')] || k['arrowup'] ? 1 : 0);
  if (!x && !y) return null;
  const l = Math.hypot(x, y);
  return { x: x / l, y: y / l };
}

function updRaid(dt) {
  const w = Raid.world, p = w.player;

  w.time -= dt;
  if (w.time <= 0) return endRaid('timeout');
  if (w.hurt > 0) w.hurt = Math.max(0, w.hurt - dt * 1.6);
  if (w.muzzle > 0) w.muzzle -= dt;
  if (w.shake > 0) w.shake = Math.max(0, w.shake - dt * 3.5);
  if (w.recoil > 0) w.recoil = Math.max(0, w.recoil - dt * RECOIL_DECAY);

  /* 移动：摇杆优先，其次 WASD */
  const st = Raid.input.move;
  const mv = (Math.abs(st.x) + Math.abs(st.y) > 0.02) ? st : (keyMove() || { x: 0, y: 0 });
  if (mv.x || mv.y) {
    moveEnt(w, p, mv.x * PLAYER_SPEED * dt, mv.y * PLAYER_SPEED * dt);
    p.walk += dt * 9;
  } else {
    p.walk = 0;
  }

  /* 医疗读条：站着读条，移动 / 受伤会打断 */
  if (w.healing) {
    if (mv.x || mv.y) {
      cancelHeal(w, '移动打断了治疗');
    } else {
      w.healing.time -= dt;
      if (w.healing.time <= 0) finishHeal(w);
    }
  }

  /* 瞄准：鼠标优先，其次右摇杆 */
  if (Raid.mouse.on) {
    const dx = Raid.mouse.x - Raid.cw / 2, dy = Raid.mouse.y - Raid.ch / 2;
    const l = Math.hypot(dx, dy);
    if (l > 10) Raid.input.aim = { x: dx / l, y: dy / l };
  }
  const aim = Raid.input.aim;
  if (aim.x || aim.y) p.ang = Math.atan2(aim.y, aim.x);

  const firing = Raid.input.firing || Raid.input.mouseFire;
  const gun = w.gun || {};
  w.cd -= dt;
  if (w.noAmmo > 0) w.noAmmo -= dt;
  if (w.reloading > 0) {
    w.reloading -= dt;
    if (w.reloading <= 0) { w.reloading = 0; finishReload(w); }
  } else if (firing && w.cd <= 0 && !w.healing) {
    if (w.mag <= 0) {
      tryReload(w);
    } else {
      /* 这一发用的是什么品质的子弹（没有记录就当普通弹） */
      const qName = (w.magQ && w.magQ.length) ? w.magQ.shift() : '普通';
      const bt = bulletType(qName);
      /* 栓动枪每发之间要拉栓，普通枪按射速连发 */
      w.cd = gun.拉栓 ? gun.拉栓 : 60 / (gun.射速 || 300);
      w.mag--;
      const pellets = Math.max(1, Math.round(gun.弹丸 || 1));
      const bloom = (w.recoil * RECOIL_SPREAD) * Math.PI / 180;
      const spread = Math.max(0, (gun.散布 || 0.05) + (bt.散布 || 0) + bloom);
      const dmg = (gun.伤害 || 10) * (bt.伤害 || 1);
      const spd = (gun.弹速 || 700) * (bt.弹速 || 1);
      /* 霰弹枪一次打出多颗弹丸，每颗各自算散布 */
      for (let i = 0; i < pellets; i++) {
        fireBullet(w, p.x + Math.cos(p.ang) * 16, p.y + Math.sin(p.ang) * 16,
          p.ang + (Math.random() - 0.5) * 2 * spread, spd, dmg, 'p',
          { 寿命: gun.子弹寿命, 爆炸半径: gun.爆炸半径, 爆炸伤害: gun.爆炸伤害, 品质: qName, 弹丸: pellets > 1 });
      }
      w.muzzle = 0.07;
      /* 这一发打完后累加后坐力：连射越来越飘，停火慢慢恢复 */
      const kick = Math.max(0, typeof gun.后坐力 === 'number' ? gun.后坐力 : 1);
      w.recoil = Math.min(RECOIL_MAX, w.recoil + kick);
      w.shake = Math.min(1, w.shake + kick * 0.07);
      playGunSound(gun);
      addFx(w, p.x + Math.cos(p.ang) * 20, p.y + Math.sin(p.ang) * 20, '#ffe6a0', 3);
      if (w.mag <= 0 && ammoLeft(w) > 0) tryReload(w);
    }
  }

  updEnemies(w, dt);
  updBullets(w, dt);
  updGrenades(w, dt);
  updCrates(w);
  updLocks(w);
  updGround(w);

  for (let i = w.floaters.length - 1; i >= 0; i--) {
    const f = w.floaters[i];
    f.life -= dt;
    f.y -= dt * 34;
    if (f.life <= 0) w.floaters.splice(i, 1);
  }
  for (let i = w.fx.length - 1; i >= 0; i--) {
    const f = w.fx[i];
    f.life -= dt;
    f.x += f.vx * dt; f.y += f.vy * dt;
    f.vx *= 0.92; f.vy *= 0.92;
    if (f.life <= 0) w.fx.splice(i, 1);
  }

  const dEx = distXY(p.x, p.y, w.extract.x, w.extract.y);
  if (dEx < w.extract.r) {
    w.prog += dt;
    if (w.prog >= EXTRACT_TIME) return endRaid('extract');
  } else if (w.prog > 0) {
    w.prog = Math.max(0, w.prog - dt * 1.6);
  }
}

function addFx(w, x, y, color, n) {
  const gs = Settings();
  if (!gs.粒子) return;
  if (gs.画质 === '低') n = Math.max(1, Math.ceil(n / 2));
  for (let i = 0; i < n; i++) {
    const a = rand(0, 6.2832), s = rand(30, 150);
    w.fx.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.15, 0.45), color: color, size: rand(1.5, 3) });
  }
}

function updEnemies(w, dt) {
  const p = w.player;
  for (const e of w.enemies) {
    if (e._dead) continue;
    if (e.hurt > 0) e.hurt -= dt;
    /* 燃烧弹持续灼烧 */
    if (e.burn > 0) {
      e.burn -= dt;
      e.hp -= (e.burnDps || 0) * dt;
      if (Math.random() < dt * 8) addFx(w, e.x + rand(-7, 7), e.y + rand(-7, 7), '#ff9a3a', 1);
      if (e.hp <= 0) { killEnemy(w, e); continue; }
    }
    e.cd -= dt;
    const def = e.def;
    const d = distXY(e.x, e.y, p.x, p.y);
    const sight = def.视野 || 300;
    if (d < sight) e.alert = true;
    else if (d > sight * 1.7) e.alert = false;

    if (e.alert) {
      e.ang = Math.atan2(p.y - e.y, p.x - e.x);
      const stop = def.远程 ? def.攻击距离 * 0.55 : def.攻击距离 * 0.75;
      /* 狙击手：站定瞄准，红线晃一会儿再开枪 */
      if (e.aiming > 0) {
        const want = Math.atan2(p.y - e.y, p.x - e.x);
        let diff = want - e.ang;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        e.ang += clamp(diff, -1.4 * dt, 1.4 * dt);
        e.aiming -= dt;
        if (e.aiming <= 0) {
          e.aiming = 0;
          if (d <= def.攻击距离 * 1.25 && lineClear(w, e.x, e.y, p.x, p.y)) {
            fireBullet(w, e.x + Math.cos(e.ang) * 14, e.y + Math.sin(e.ang) * 14,
              e.ang + rand(-0.02, 0.02), def.弹速 || 420, def.伤害 || 10, 'e',
              { 追踪: def.追踪, 狙击: true });
            addFx(w, e.x + Math.cos(e.ang) * 16, e.y + Math.sin(e.ang) * 16, '#ffcf9a', 3);
          }
        }
        continue;
      }
      if (d > stop) {
        const sp = (def.速度 || 70) * dt;
        moveEnt(w, e, Math.cos(e.ang) * sp, Math.sin(e.ang) * sp);
        e.walk += dt * 8;
        if (d > stop && (e.x === e.x)) {
          const side = e.ang + Math.PI / 2;
          moveEnt(w, e, Math.cos(side) * sp * 0.35, Math.sin(side) * sp * 0.35);
        }
      }
      if (d <= def.攻击距离 && e.cd <= 0) {
        if (def.瞄准时间) {
          if (lineClear(w, e.x, e.y, p.x, p.y)) {
            e.aiming = def.瞄准时间;
            e.cd = def.攻击间隔 || 1;
          }
        } else {
          e.cd = def.攻击间隔 || 1;
          if (def.远程) {
            fireBullet(w, e.x + Math.cos(e.ang) * 14, e.y + Math.sin(e.ang) * 14,
              e.ang + rand(-0.07, 0.07), def.弹速 || 420, def.伤害 || 10, 'e',
              { 追踪: def.追踪 });
            addFx(w, e.x + Math.cos(e.ang) * 16, e.y + Math.sin(e.ang) * 16, '#ffb87a', 2);
          } else {
            damagePlayer(w, def.伤害 || 8);
          }
        }
      }
    } else {
      e.aiming = 0;
      e.t -= dt;
      if (e.t <= 0) {
        e.t = rand(0.5, 1.9);
        e.dir = rand(0, Math.PI * 2);
        e.moving = Math.random() < 0.6;
      }
      if (e.moving) {
        e.ang = e.dir;
        const sp = (def.速度 || 70) * 0.5 * dt;
        const nx = e.x + Math.cos(e.dir) * sp;
        const ny = e.y + Math.sin(e.dir) * sp;
        if (circleHitsSolid(w, nx, e.y, e.r)) e.dir += rand(1.2, 2.4);
        else e.x = nx;
        if (circleHitsSolid(w, e.x, ny, e.r)) e.dir += rand(1.2, 2.4);
        else e.y = ny;
        e.walk += dt * 5;
      }
    }
  }
}

function fireBullet(w, x, y, ang, speed, dmg, own, opts) {
  const extra = opts || {};
  const b = {
    x: x, y: y, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed,
    dmg: dmg, own: own, life: extra.寿命 || 1.6
  };
  if (extra.追踪) b.home = extra.追踪;
  if (extra.爆炸半径) {
    b.boomR = extra.爆炸半径;
    b.boom = extra.爆炸伤害 || dmg || 20;
  }
  if (extra.品质) {
    b.q = extra.品质;
    const bt = bulletType(extra.品质);
    b.pen = bt.穿甲 || 0;
    if (bt.灼烧) { b.burn = bt.灼烧; b.burnT = bt.灼烧时间 || 2; }
  }
  if (extra.弹丸) b.pellet = true;
  if (extra.狙击) b.sniper = true;
  w.bullets.push(b);
}

/* 护甲减伤：护甲 0~1，穿甲 0~1 抵消部分护甲 */
function enemyArmorFactor(e, pen) {
  const armor = e ? (typeof e.armor === 'number' ? e.armor
    : (e.def && typeof e.def.护甲 === 'number' ? e.def.护甲 : 0)) : 0;
  const p = clamp(typeof pen === 'number' ? pen : 0, 0, 1);
  return Math.max(0.05, 1 - armor * (1 - p));
}

function updBullets(w, dt) {
  const p = w.player;
  for (let i = w.bullets.length - 1; i >= 0; i--) {
    const b = w.bullets[i];
    b.life -= dt;
    const speed = Math.hypot(b.vx, b.vy);
    const steps = Math.max(1, Math.ceil((speed * dt) / 9));
    let dead = false;
    for (let s = 0; s < steps && !dead; s++) {
      /* 追踪弹：每小步只转一点，不能瞬间拐弯 */
      if (b.home) {
        const cur = Math.atan2(b.vy, b.vx);
        const want = Math.atan2(p.y - b.y, p.x - b.x);
        let diff = want - cur;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const turn = clamp(diff, -b.home * (dt / steps), b.home * (dt / steps));
        const sp = Math.hypot(b.vx, b.vy);
        b.vx = Math.cos(cur + turn) * sp;
        b.vy = Math.sin(cur + turn) * sp;
      }
      b.x += (b.vx * dt) / steps;
      b.y += (b.vy * dt) / steps;
      if (isSolidAt(w, b.x, b.y)) {
        if (b.boomR) explodeAt(w, b.x, b.y, b.boomR, b.boom, b.own);
        else addFx(w, b.x, b.y, '#d8d2c0', 3);
        dead = true;
        break;
      }
      if (b.own === 'p') {
        for (const e of w.enemies) {
          if (e._dead) continue;
          if (distXY(b.x, b.y, e.x, e.y) < e.r + 3) {
            const real = b.dmg * enemyArmorFactor(e, b.pen || 0);
            e.hp -= real;
            e.hurt = 0.18;
            e.alert = true;
            if (b.burn) {
              e.burn = Math.max(e.burn || 0, b.burnT || 2);
              e.burnDps = Math.max(e.burnDps || 0, b.burn);
            }
            addFx(w, b.x, b.y, '#e06a5a', 5);
            w.floaters.push({ x: e.x + rand(-6, 6), y: e.y - 16, txt: '-' + Math.round(real), life: 0.7, color: '#ffe08a' });
            if (e.hp <= 0) killEnemy(w, e);
            if (b.boomR) explodeAt(w, b.x, b.y, b.boomR, b.boom, b.own);
            dead = true;
            break;
          }
        }
      } else if (distXY(b.x, b.y, p.x, p.y) < p.r + 2) {
        damagePlayer(w, b.dmg);
        dead = true;
      }
    }
    if (!dead && b.life <= 0 && b.boomR) {
      explodeAt(w, b.x, b.y, b.boomR, b.boom, b.own);
    }
    if (dead || b.life <= 0) w.bullets.splice(i, 1);
  }
  for (let i = w.enemies.length - 1; i >= 0; i--) {
    if (w.enemies[i].hp <= 0) w.enemies.splice(i, 1);
  }
}

/* 范围伤害：手榴弹、RPG 共用 */
function explodeAt(w, x, y, radius, dmg, own) {
  radius = Math.max(20, radius || 90);
  dmg = dmg || 60;
  w.blasts.push({ x: x, y: y, r: radius, life: 0.32, lifeMax: 0.32 });
  addFx(w, x, y, '#ffb347', 18);
  for (const e of w.enemies.slice()) {
    if (e._dead) continue;
    const d = distXY(x, y, e.x, e.y);
    if (d > radius + e.r) continue;
    const fall = clamp(1 - d / (radius + e.r), 0.4, 1);
    const real = dmg * fall * enemyArmorFactor(e, 0.35);
    e.hp -= real;
    e.hurt = 0.25;
    e.alert = true;
    w.floaters.push({ x: e.x + rand(-6, 6), y: e.y - 20, txt: '-' + Math.round(real), life: 0.8, color: '#ffb347' });
    if (e.hp <= 0) killEnemy(w, e);
  }
}

function itemIsGrenade(d) {
  return !!d && d.类别 === '道具' && typeof d.爆炸伤害 === 'number';
}

function findGrenade() {
  for (const g of [Grids.bag, Grids.pouch, Grids.safe]) {
    if (!g) continue;
    for (const it of g.items) {
      const d = itemDef(it.id);
      if (itemIsGrenade(d)) return { grid: g, it: it, def: d };
    }
  }
  return null;
}

function countGrenades() {
  let n = 0;
  for (const g of [Grids.bag, Grids.pouch, Grids.safe]) {
    if (!g) continue;
    for (const it of g.items) if (itemIsGrenade(itemDef(it.id))) n++;
  }
  return n;
}

function throwGrenadeFromItem(grid, it) {
  const w = Raid.world;
  if (!w || !it) return false;
  const d = itemDef(it.id);
  if (!itemIsGrenade(d)) return false;
  const p = w.player;
  const speed = d.投掷速度 || 520;
  const fuse = d.引信 || 1.2;
  w.grenades.push({
    x: p.x + Math.cos(p.ang) * (p.r + 4),
    y: p.y + Math.sin(p.ang) * (p.r + 4),
    vx: Math.cos(p.ang) * speed,
    vy: Math.sin(p.ang) * speed,
    traveled: 0,
    maxDist: d.投掷距离 || 260,
    fuse: fuse,
    fuseMax: fuse,
    radius: d.爆炸半径 || 110,
    dmg: d.爆炸伤害 || 80
  });
  grid.remove(it);
  App.selected = null;
  toast('投出 ' + d.名称);
  refresh();
  return true;
}

function throwGrenade() {
  const f = findGrenade();
  if (!f) return toast('背包里没有手榴弹');
  return throwGrenadeFromItem(f.grid, f.it);
}

function updGrenades(w, dt) {
  for (let i = w.grenades.length - 1; i >= 0; i--) {
    const g = w.grenades[i];
    g.fuse -= dt;
    const sp = Math.hypot(g.vx, g.vy);
    if (sp > 0.01 && g.traveled < g.maxDist) {
      const step = Math.min(sp * dt, g.maxDist - g.traveled);
      const nx = g.x + (g.vx / sp) * step;
      const ny = g.y + (g.vy / sp) * step;
      if (isSolidAt(w, nx, ny)) {
        g.vx = 0; g.vy = 0;
      } else {
        g.x = nx; g.y = ny; g.traveled += step;
        if (g.traveled >= g.maxDist - 0.01) { g.vx = 0; g.vy = 0; }
      }
    }
    if (g.fuse <= 0) {
      explodeAt(w, g.x, g.y, g.radius, g.dmg, 'p');
      w.grenades.splice(i, 1);
    }
  }
  for (let i = w.blasts.length - 1; i >= 0; i--) {
    w.blasts[i].life -= dt;
    if (w.blasts[i].life <= 0) w.blasts.splice(i, 1);
  }
  for (let i = w.enemies.length - 1; i >= 0; i--) {
    if (w.enemies[i].hp <= 0) w.enemies.splice(i, 1);
  }
}

function killEnemy(w, e) {
  if (e._dead) return;
  e._dead = true;
  w.kills++;
  const def = e.def;
  addFx(w, e.x, e.y, '#b04a3a', 12);
  w.crates.push({
    x: e.x, y: e.y, kind: 'reward', 表: def.掉落 || 'loot_scav',
    grid: null, size: def.奖励箱尺寸 || [5, 4]
  });
  w.floaters.push({ x: e.x, y: e.y - 24, txt: '击杀 ' + def.名称, life: 1.1, color: '#7ee2a8' });
}

function damagePlayer(w, dmg) {
  const p = w.player;
  const red = playerDamageReduction();
  const real = Math.max(1, dmg * (1 - red));
  p.hp -= real;
  w.hurt = 1;
  if (w.healing) cancelHeal(w, '受到攻击，治疗中断');
  if (Settings().震动 && typeof navigator !== 'undefined' && navigator.vibrate) {
    try { navigator.vibrate(35); } catch (e) {}
  }
  addFx(w, p.x, p.y, '#c04a3a', 6);
  w.floaters.push({ x: p.x + rand(-6, 6), y: p.y - 18, txt: '-' + Math.round(real), life: 0.7, color: '#ff8a7a' });
  if (p.hp <= 0) { p.hp = 0; endRaid('dead'); }
}

function updCrates(w) {
  const p = w.player;
  let best = null, bd = 1e9;
  for (const c of w.crates) {
    const d = distXY(p.x, p.y, c.x, c.y);
    if (d < PICK_RANGE && d < bd) { bd = d; best = c; }
  }
  Raid.nearCrate = best;
}

/* ---------------- 锁门 / 钥匙 ---------------- */
function rectDist(px, py, r, T) {
  const x0 = r.x * T, y0 = r.y * T, x1 = (r.x + r.w) * T, y1 = (r.y + r.h) * T;
  const dx = Math.max(x0 - px, 0, px - x1);
  const dy = Math.max(y0 - py, 0, py - y1);
  return Math.hypot(dx, dy);
}

function updLocks(w) {
  const p = w.player;
  let best = null, bd = 1e9;
  for (const lk of w.locks) {
    if (lk.opened) continue;
    const d = rectDist(p.x, p.y, lk.rect, w.T);
    if (d < PICK_RANGE && d < bd) { bd = d; best = lk; }
  }
  Raid.nearDoor = best;
}

function findKeyFor(lock) {
  const grids = [Grids.bag, Grids.pouch, Grids.safe];
  for (const g of grids) {
    if (!g) continue;
    for (const it of g.items) {
      const d = itemDef(it.id);
      if (d.类别 !== '钥匙') continue;
      if (d.开锁 === lock.id || it.id === lock.keyId) return { grid: g, it: it, def: d };
    }
  }
  return null;
}

function tryUnlockDoor(lock) {
  const w = Raid.world;
  if (!w || !lock || lock.opened) return;
  const key = findKeyFor(lock);
  if (!key) return toast('需要 ' + (lock.name || '钥匙') + '的钥匙');
  const r = lock.rect;
  for (let y = r.y; y < r.y + r.h; y++) {
    for (let x = r.x; x < r.x + r.w; x++) {
      if (x >= 0 && y >= 0 && x < w.W && y < w.H) w.solid[y * w.W + x] = 0;
    }
  }
  lock.opened = true;
  if (typeof key.def.耐久 === 'number') {
    key.it.u = (typeof key.it.u === 'number' ? key.it.u : key.def.耐久) - 1;
    if (key.it.u <= 0) key.grid.remove(key.it);
  }
  w.mini = buildMini(w);
  Raid.nearDoor = null;
  toast('用 ' + key.def.名称 + ' 打开了 ' + lock.name);
  syncAndSave();
}

/* ---------------- 弹药 / 地面物品 ---------------- */
function ammoGrids() {
  const arr = [];
  if (Grids.pouch) arr.push(Grids.pouch);
  arr.push(Grids.bag);
  if (Grids.safe) arr.push(Grids.safe);
  return arr;
}
function ammoLeft(w) {
  let n = 0;
  for (const g of ammoGrids()) {
    for (const it of g.items) {
      const d = itemDef(it.id);
      if (d.类别 === '弹药' && d.口径 === w.cal) n += it.n || 0;
    }
  }
  return n;
}

function tryReload(w) {
  if (!w || w.reloading > 0) return;
  if (w.mag >= w.magCap) return;
  if (ammoLeft(w) <= 0) {
    if (w.noAmmo <= 0) {
      toast(w.cal ? '没有 ' + w.cal + ' 子弹了' : '手上没有武器');
      w.noAmmo = 2.5;
    }
    return;
  }
  w.reloading = w.reloadTime || RELOAD_TIME;
}

function finishReload(w) {
  let need = w.magCap - w.mag;
  let got = 0;
  if (!Array.isArray(w.magQ)) w.magQ = [];
  for (const g of ammoGrids()) {
    if (got >= need) break;
    for (const it of g.items.slice()) {
      if (got >= need) break;
      const d = itemDef(it.id);
      if (d.类别 !== '弹药' || d.口径 !== w.cal) continue;
      const take = Math.min(need - got, it.n || 0);
      it.n = (it.n || 0) - take;
      got += take;
      /* 记下每一发压进弹匣的子弹品质，开火时依次取出 */
      const q = d.品质 || '普通';
      for (let i = 0; i < take; i++) w.magQ.push(q);
      if (it.n <= 0) g.remove(it);
    }
  }
  w.mag += got;
  toast(got > 0 ? '装填 ' + got + ' 发' : '没有子弹可装');
  syncAndSave();
}

/* 地上的东西：走远一点才会自动捡，免得刚丢下就又捡回来 */
function updGround(w) {
  const p = w.player;
  for (let i = w.ground.length - 1; i >= 0; i--) {
    const gi = w.ground[i];
    const d = distXY(p.x, p.y, gi.x, gi.y);
    if (!gi.armed) {
      if (d > PICKUP_RANGE * 2) gi.armed = true;
      continue;
    }
    if (d > PICKUP_RANGE) continue;
    if (Grids.bag.addAuto(gi.it)) {
      w.ground.splice(i, 1);
      toast('捡起 ' + itemDef(gi.it.id).名称);
      syncAndSave();
    }
  }
}

/* ---------------- 面板（箱子 / 背包） ---------------- */
function openLoot(crate) {
  if (!crate) return;
  if (!crate.grid) {
    crate.grid = rollLoot(crate.表 || 'loot_common');
    if (crate.size) {
      const g = new Grid(crate.size[0], crate.size[1]);
      for (const it of crate.grid.items) g.addAuto(it);
      crate.grid = g;
    }
  }
  Grids.loot = crate.grid;
  Grids.loot.id = 'loot';
  Raid.panel = { kind: 'loot', crate: crate };
  pauseForPanel();
  renderPanel();
}

function openBagPanel() {
  Grids.loot = null;
  Raid.panel = { kind: 'bag' };
  pauseForPanel();
  renderPanel();
}

function pauseForPanel() {
  Raid.paused = true;
  Raid.sticks = {};
  Raid.input.firing = false;
  Raid.input.mouseFire = false;
  Raid.input.move = { x: 0, y: 0 };
  if (Raid.world) cancelHeal(Raid.world, null);
  App.selected = null;
  $('#overlay').classList.remove('hidden');
  renderActions();
}

function closePanel() {
  Raid.panel = null;
  Grids.loot = null;
  Raid.paused = false;
  App.selected = null;
  $('#overlay').classList.add('hidden');
  $('#overlay').innerHTML = '';
  Raid.last = performance.now();
  renderActions();
  syncAndSave();
}

function renderPanel() {
  const ov = $('#overlay');
  if (!ov) return;
  if (!Raid.panel) {
    ov.classList.add('hidden');
    ov.innerHTML = '';
    return;
  }
  const kind = Raid.panel.kind;
  ov.classList.remove('hidden');
  ov.innerHTML = '';

  const head = el('div', 'loot-head');
  let title = '';
  if (kind === 'loot') {
    const isReward = Raid.panel.crate && Raid.panel.crate.kind === 'reward';
    title = (isReward ? '🎁 奖励箱' : '📦 物资箱') + ' · ' + (Grids.loot ? Grids.loot.items.length : 0) + ' 件';
  } else {
    title = '🎒 我的背包';
  }
  head.appendChild(el('div', 'loot-title',
    `<span>${title}</span><span class="dim">${kind === 'loot' ? '左背包 / 右箱子' : '左背包 / 右弹药袋'}</span>`));
  const xBtn = el('button', 'close-x', '✕');
  xBtn.onclick = () => closePanel();
  head.appendChild(xBtn);
  ov.appendChild(head);

  const availW = Math.min(window.innerWidth || 390, 620) - 24 - 10;
  const half = Math.max(110, availW / 2);
  const right = kind === 'loot' ? Grids.loot : Grids.pouch;
  const csL = clamp(Math.floor((half - 6) / Grids.bag.w), 15, 38);
  const csR = right ? clamp(Math.floor((half - 6) / right.w), 15, 38) : 30;

  const cols = el('div', 'loot-cols');
  const c1 = el('div', 'col');
  c1.appendChild(gridPanel(Grids.bag, 'bag', '我的背包', csL, true));
  if (Grids.safe) {
    const csS = clamp(Math.floor((half - 6) / Grids.safe.w), 15, 38);
    c1.appendChild(gridPanel(Grids.safe, 'safe', '保险箱（阵亡不掉）', csS, true));
  }
  const c2 = el('div', 'col');
  if (right) {
    c2.appendChild(gridPanel(right, kind === 'loot' ? 'loot' : 'pouch',
      kind === 'loot' ? '箱子' : '弹药袋', csR, true));
  } else {
    c2.appendChild(el('div', 'hintline', '没有装备弹药袋<br>换弹会用背包里的子弹'));
  }
  cols.appendChild(c1);
  cols.appendChild(c2);
  ov.appendChild(cols);

  if (kind === 'loot') {
    const row = el('div', 'act-btns');
    const take = el('button', 'btn primary', '能装的全收进背包');
    take.onclick = () => {
      const g = Grids.loot;
      if (!g) return;
      let n = 0;
      for (const it of g.items.slice()) { if (transferItem(g, it, Grids.bag)) n++; }
      toast(n ? '收进 ' + n + ' 件' : '背包放不下了');
      App.selected = null;
      renderPanel();
      renderActions();
      syncAndSave();
    };
    row.appendChild(take);
    ov.appendChild(row);
    ov.appendChild(el('div', 'hintline', '拖动物品或先点选物品再点目标格子移动；双击物品直接在箱子和背包之间移动，点一下也能用下方按钮。'));
  } else {
    ov.appendChild(el('h2', 'sec', '装备'));
    const list = el('div', 'equip-list');
    for (const s of EQUIP_SLOTS) {
      const id = Save.data.equipped[s.key];
      const d = id ? Items[id] : null;
      const isG = s.key === 'gun' || s.key === 'gun2';
      const on = isG && activeGunSlot() === s.key;
      const row = el('div', 'eq-row' + (on ? ' on' : ''));
      let extra = '';
      if (d && isG) {
        const m = Save.data.mags[d.id];
        const st = gunWithMods(d, gunModsOfEquipped(s.key));
        extra = ' · 弹匣 ' + (typeof m === 'number' ? Math.min(m, st.弹匣容量) : st.弹匣容量) + '/' + st.弹匣容量;
      }
      row.innerHTML = `<span class="eq-lb">${s.label}</span>` +
        `<span class="eq-nm">${d ? d.图标 + ' ' + d.名称 + extra : '—'}</span>` +
        (on ? '<span class="eq-on">使用中</span>' : '');
      list.appendChild(row);
    }
    ov.appendChild(list);
    const row = el('div', 'act-btns');
    const sw = el('button', 'btn primary', '切换武器');
    sw.onclick = () => { switchGun(); renderPanel(); };
    row.appendChild(sw);
    ov.appendChild(row);
    ov.appendChild(el('div', 'hintline', '点背包里的装备 → 底部「装备」可以现场换枪换甲。'));
  }
}

/* ---------------- HUD ---------------- */
function buildHud() {
  const hud = $('#hud');
  hud.innerHTML = `
    <div class="hud-top">
      <div class="hp"><div class="hp-fill" id="hpfill"></div><span id="hptext">100 / 100</span></div>
      <div class="hud-right"><span id="timer">00:00</span><span id="killn">击杀 0</span></div>
    </div>
    <div class="exhint"><span id="exarrow" style="display:inline-block;transition:transform .2s">➤</span> <span id="extxt">撤离点</span></div>
    <div class="hud-ctx">
      <button class="raidbtn hot hidden" id="btnsearch">搜索</button>
      <button class="raidbtn hidden" id="btndoor">开门</button>
    </div>
    <div class="hud-bottom">
      <div class="quickrow">
        <button class="qslot" id="btnnade">
          <span class="qic" id="nadeic">💣</span>
          <span class="qtx" id="nadetx">道具</span>
          <b id="naden">0</b>
        </button>
        <button class="qslot heal" id="btnheal">
          <span class="qic" id="medic">🩹</span>
          <span class="qtx" id="medtx">回血</span>
          <b id="medn">0</b>
        </button>
      </div>
      <div class="weaprow">
        <button class="gunchip" id="chip1"></button>
        <button class="gunchip" id="chip2"></button>
        <button class="raidbtn mini" id="btnreload">换弹</button>
      </div>
    </div>
    <div class="hud-tools">
      <button class="raidbtn mini" id="btnbag">🎒 背包</button>
      <button class="raidbtn mini dim" id="btnabandon">放弃</button>
    </div>`;
  $('#btnsearch').onclick = () => { if (Raid.nearCrate) openLoot(Raid.nearCrate); };
  $('#btndoor').onclick = () => { if (Raid.nearDoor) tryUnlockDoor(Raid.nearDoor); };
  $('#btnreload').onclick = () => {
    if (!Raid.world) return;
    if (Raid.world.mag >= Raid.world.magCap) return toast('弹匣是满的');
    tryReload(Raid.world);
  };
  $('#btnnade').onclick = () => throwGrenade();
  $('#btnheal').onclick = healBest;
  $('#btnbag').onclick = () => openBagPanel();
  $('#chip1').onclick = () => switchGun('gun');
  $('#chip2').onclick = () => switchGun('gun2');
  $('#btnabandon').onclick = () => {
    if (Raid.world && confirm('放弃这次行动？背包里的东西会全部丢失。')) endRaid('abandon');
  };
}

function healBest() {
  if (!Raid.world) return;
  const m = findBestMed();
  if (!m) return toast('背包里没有医疗物资');
  return startHeal(m.grid, m.it);
}

/* 挑一种最不浪费的医疗物资（回血溢出最少的那种） */
function findBestMed() {
  const p = Raid.world ? Raid.world.player : null;
  const missing = p ? Math.max(0, p.maxhp - p.hp) : 0;
  const grids = [Grids.bag];
  if (Grids.pouch) grids.push(Grids.pouch);
  if (Grids.safe) grids.push(Grids.safe);
  let best = null;
  for (const g of grids) {
    if (!g) continue;
    for (const it of g.items) {
      const d = itemDef(it.id);
      if (!d.治疗) continue;
      const waste = Math.max(0, d.治疗 - missing);
      if (!best || waste < best.waste) best = { grid: g, it: it, def: d, waste: waste };
    }
  }
  return best;
}

/* 医疗读条：开始使用（不立刻回血），读条结束才生效 */
function startHeal(grid, it) {
  const w = Raid.world;
  if (!w || !it || !grid) return false;
  const d = itemDef(it.id);
  if (!d.治疗) return false;
  if (w.healing) return toast('正在使用 ' + w.healing.def.名称);
  if (w.player.hp >= w.player.maxhp) return toast('生命值是满的');
  const t = (typeof d.使用时间 === 'number' && d.使用时间 > 0) ? d.使用时间 : 1.0;
  w.healing = { grid: grid, it: it, def: d, time: t, total: t };
  w.reloading = 0;
  toast('开始使用 ' + d.名称 + '（' + t + ' 秒）');
  return true;
}
function cancelHeal(w, msg) {
  if (!w || !w.healing) return;
  w.healing = null;
  if (msg) toast(msg);
}
function finishHeal(w) {
  const h = w && w.healing;
  if (!h) return;
  w.healing = null;
  if (!h.grid.items.includes(h.it)) return;
  const p = w.player;
  const before = p.hp;
  p.hp = Math.min(p.maxhp, p.hp + h.def.治疗);
  h.grid.remove(h.it);
  App.selected = null;
  toast('使用 ' + h.def.名称 + '，回复 ' + Math.round(p.hp - before) + ' 生命');
  syncAndSave();
}

function updateHud() {
  const w = Raid.world;
  if (!w) return;
  const p = w.player;
  const fill = $('#hpfill');
  if (!fill) return;
  fill.style.width = (100 * p.hp / p.maxhp) + '%';
  fill.style.background = p.hp < 35 ? 'linear-gradient(90deg,#a73a3a,#f0897a)' : 'linear-gradient(90deg,#3aa76d,#7ee2a8)';
  $('#hptext').textContent = Math.ceil(p.hp) + ' / ' + p.maxhp;
  const t = Math.max(0, w.time);
  $('#timer').textContent = pad2(Math.floor(t / 60)) + ':' + pad2(Math.floor(t % 60));
  $('#killn').textContent = '击杀 ' + w.kills;

  /* 两个枪位 */
  const eq = Save.data.equipped;
  const active = activeGunSlot();
  const chip = (elId, slot) => {
    const b = $(elId);
    const id = eq[slot];
    const d = id ? Items[id] : null;
    const on = active === slot && d;
    b.classList.toggle('hidden', !d);
    b.classList.toggle('on', !!on);
    if (d) {
      const cap = slot === active ? w.magCap : gunWithMods(d, gunModsOfEquipped(slot)).弹匣容量;
      const m = slot === active ? w.mag : (typeof Save.data.mags[id] === 'number' ? Math.min(Save.data.mags[id], cap) : cap);
      const q = (slot === active && w.magQ && w.magQ.length) ? w.magQ[0] : '普通';
      const sig = slot + '|' + id + '|' + m + '|' + cap + '|' + (on ? 1 : 0) + '|' + q;
      if (b._sig !== sig) {
        b._sig = sig;
        const tex = itemTexture(d);
        const thumb = tex
          ? `<img class="gk-tex" src="${tex}" alt="">`
          : `<span class="gk-ic">${d.图标 || ''}</span>`;
        b.innerHTML = `<span class="gk">${slot === 'gun' ? '1' : '2'}</span>` +
          thumb + `${d.名称} <b>${m}/${cap}</b>` +
          `<i class="qdot" title="${q}" style="background:${bulletType(q).颜色}"></i>`;
      }
    }
  };
  chip('#chip1', 'gun');
  chip('#chip2', 'gun2');
  const nadeN = countGrenades();
  $('#naden').textContent = nadeN;
  const nb = $('#btnnade');
  nb.disabled = nadeN <= 0 || !!w.healing;
  const nade = findGrenade();
  const ntx = $('#nadetx');
  if (ntx) ntx.textContent = nade ? nade.def.名称 : '无道具';
  const nic = $('#nadeic');
  if (nic && nade) nic.textContent = nade.def.图标 || '💣';

  const d = distXY(p.x, p.y, w.extract.x, w.extract.y);
  const ang = Math.atan2(w.extract.y - p.y, w.extract.x - p.x) * 180 / Math.PI;
  $('#exarrow').style.transform = 'rotate(' + (ang + 90) + 'deg)';
  let exText = '撤离点 ' + Math.round(d / w.T) + ' 格';
  if (isNightMap(w)) exText += hasNightVision() ? ' · 夜战' : ' · 夜战 · 需夜视仪';
  $('#extxt').textContent = exText;

  const bs = $('#btnsearch');
  if (Raid.nearCrate) {
    bs.classList.remove('hidden');
    bs.textContent = Raid.nearCrate.kind === 'reward' ? '🎁 开奖励箱' : '📦 搜物资箱';
  } else {
    bs.classList.add('hidden');
  }
  const bd = $('#btndoor');
  if (Raid.nearDoor) {
    bd.classList.remove('hidden');
    bd.textContent = '🔒 ' + Raid.nearDoor.name;
  } else {
    bd.classList.add('hidden');
  }
  let meds = Grids.bag.items.filter(it => itemDef(it.id).治疗).length;
  if (Grids.pouch) meds += Grids.pouch.items.filter(it => itemDef(it.id).治疗).length;
  if (Grids.safe) meds += Grids.safe.items.filter(it => itemDef(it.id).治疗).length;
  $('#medn').textContent = meds;
  const hb = $('#btnheal');
  hb.disabled = !meds || p.hp >= p.maxhp || !!w.healing;
  const med = findBestMed();
  const mtx = $('#medtx');
  if (mtx) mtx.textContent = w.healing ? '使用中…' : (med ? med.def.名称 : '无医疗');
  const mic = $('#medic');
  if (mic) mic.textContent = med ? (med.def.图标 || '🩹') : '🩹';

  const rb = $('#btnreload');
  const ammo = ammoLeft(w);
  rb.textContent = w.reloading > 0 ? '换弹中…' : '换弹 ' + ammo;
  rb.disabled = w.reloading > 0 || w.mag >= w.magCap || ammo <= 0 || !!w.healing;
}

/* ---------------- 输入 ---------------- */
function setupKeyboard() {
  if (Raid.kbBound) return;
  Raid.kbBound = true;
  window.addEventListener('keydown', e => {
    const k = (e.key || '').toLowerCase();
    Raid.keys[k] = true;
    if (!Raid.on) return;
    const act = keyToAction(k);
    if (!act) return;
    if (act === '换弹') {
      if (Raid.world) tryReload(Raid.world);
    } else if (act === '背包') {
      e.preventDefault();
      if (Raid.panel) closePanel(); else openBagPanel();
    } else if (act === '交互') {
      if (Raid.nearCrate) openLoot(Raid.nearCrate);
      else if (Raid.nearDoor) tryUnlockDoor(Raid.nearDoor);
      else if (Raid.panel) closePanel();
    } else if (act === '开门') {
      if (Raid.nearDoor) tryUnlockDoor(Raid.nearDoor);
    } else if (act === '手雷') {
      throwGrenade();
    } else if (act === '治疗') {
      healBest();
    } else if (act === '主武器') {
      switchGun('gun');
    } else if (act === '副武器') {
      switchGun('gun2');
    } else if (act === '关闭') {
      if (Raid.panel) closePanel();
    }
  });
  window.addEventListener('keyup', e => {
    Raid.keys[(e.key || '').toLowerCase()] = false;
  });
  window.addEventListener('blur', () => { Raid.keys = {}; });
}

function setupCanvas() {
  if (Raid.cvBound) return;
  Raid.cvBound = true;
  const cv = $('#cv');
  Raid.cv = cv;
  Raid.ctx = cv.getContext('2d');

  cv.addEventListener('pointerdown', e => {
    if (!Raid.on || Raid.paused) return;
    const r = cv.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    if (e.pointerType === 'mouse') {
      Raid.mouse.on = true;
      Raid.mouse.x = x; Raid.mouse.y = y;
      Raid.input.mouseFire = true;
      e.preventDefault();
      return;
    }
    const kind = x < r.width * 0.5 ? 'move' : 'aim';
    for (const k in Raid.sticks) { if (Raid.sticks[k].kind === kind) return; }
    Raid.sticks[e.pointerId] = { kind: kind, ox: x, oy: y, x: x, y: y, nx: 0, ny: 0, mag: 0 };
    try { cv.setPointerCapture(e.pointerId); } catch (err) {}
    e.preventDefault();
  }, { passive: false });

  cv.addEventListener('pointermove', e => {
    const r = cv.getBoundingClientRect();
    const px = e.clientX - r.left, py = e.clientY - r.top;
    if (e.pointerType === 'mouse') {
      Raid.mouse.on = true;
      Raid.mouse.x = px; Raid.mouse.y = py;
      return;
    }
    const s = Raid.sticks[e.pointerId];
    if (!s) return;
    s.x = px; s.y = py;
    const R = Settings().摇杆半径 || 54;
    const dx = s.x - s.ox, dy = s.y - s.oy;
    const d = Math.hypot(dx, dy);
    s.mag = Math.min(1, d / R);
    if (d > 0.001) { s.nx = dx / d; s.ny = dy / d; } else { s.nx = 0; s.ny = 0; }
    if (s.kind === 'move') {
      Raid.input.move = { x: s.nx * s.mag, y: s.ny * s.mag };
    } else {
      if (d > 8) Raid.input.aim = { x: s.nx, y: s.ny };
      Raid.input.firing = d > (Settings().摇杆死区 || 18);
    }
    e.preventDefault();
  }, { passive: false });

  const end = e => {
    if (e.pointerType === 'mouse') { Raid.input.mouseFire = false; return; }
    const s = Raid.sticks[e.pointerId];
    if (!s) return;
    delete Raid.sticks[e.pointerId];
    if (s.kind === 'move') Raid.input.move = { x: 0, y: 0 };
    else Raid.input.firing = false;
  };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);
  window.addEventListener('resize', () => { if (Raid.on) resizeCanvas(); });
}

/* ---------------- 绘制 ---------------- */
function rr(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawRaid() {
  const ctx = Raid.ctx;
  const w = Raid.world;
  if (!ctx || !w) return;
  const cw = Raid.cw, ch = Raid.ch;
  ctx.setTransform(Raid.dpr, 0, 0, Raid.dpr, 0, 0);
  ctx.fillStyle = '#080a0d';
  ctx.fillRect(0, 0, cw, ch);

  const z = clamp(cw / 520, 0.62, 1.8);
  const p = w.player;
  const T = w.T;

  ctx.save();
  const sh = w.shake > 0 ? w.shake : 0;
  const shx = sh ? (Math.random() - 0.5) * 9 * sh : 0;
  const shy = sh ? (Math.random() - 0.5) * 9 * sh : 0;
  ctx.translate(cw / 2 - p.x * z + shx, ch / 2 - p.y * z + shy);
  ctx.scale(z, z);

  const vx0 = p.x - cw / 2 / z, vx1 = p.x + cw / 2 / z;
  const vy0 = p.y - ch / 2 / z, vy1 = p.y + ch / 2 / z;

  ctx.fillStyle = w.wall;
  ctx.fillRect(vx0, vy0, vx1 - vx0, vy1 - vy0);

  const tx0 = Math.max(0, Math.floor(vx0 / T)), tx1 = Math.min(w.W - 1, Math.floor(vx1 / T));
  const ty0 = Math.max(0, Math.floor(vy0 / T)), ty1 = Math.min(w.H - 1, Math.floor(vy1 / T));
  for (let y = ty0; y <= ty1; y++) {
    for (let x = tx0; x <= tx1; x++) {
      if (w.solid[y * w.W + x]) continue;
      const odd = (x + y) & 1;
      ctx.fillStyle = odd ? w.floorA : w.floorB;
      ctx.fillRect(x * T, y * T, T, T);
      /* 靠墙一侧压暗，做出一点立体感 */
      const up = y > 0 && w.solid[(y - 1) * w.W + x];
      const lf = x > 0 && w.solid[y * w.W + x - 1];
      if (up) { ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.fillRect(x * T, y * T, T, 5); }
      if (lf) { ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(x * T, y * T, 5, T); }
      if (!up && !lf && !w.solid[(y + 1) * w.W + x]) {
        ctx.fillStyle = 'rgba(255,255,255,.02)';
        ctx.fillRect(x * T + 6, y * T + 8, T - 12, 2);
      }
    }
  }

  drawLocks(ctx, w);
  drawExtract(ctx, w);
  drawGroundItems(ctx, w);
  drawCrates(ctx, w);
  drawGrenades(ctx, w);
  for (const e of w.enemies) drawEnemy(ctx, e, w);
  drawBullets(ctx, w);
  drawBlasts(ctx, w);
  drawPlayer(ctx, w);
  drawOverlaysWorld(ctx, w);
  ctx.restore();

  if (isNightMap(w)) drawNightOverlay(ctx, w, cw, ch);
  drawSticks(ctx);
  if (shouldShowMinimap(w)) drawMinimap(ctx, w, cw, ch);

  if (w.hurt > 0) {
    ctx.fillStyle = 'rgba(170,32,32,' + (0.32 * w.hurt) + ')';
    ctx.fillRect(0, 0, cw, ch);
  }
  if (p.hp > 0 && p.hp < 35) {
    const a = 0.1 + 0.08 * Math.sin(performance.now() / 260);
    ctx.fillStyle = 'rgba(200,40,40,' + a + ')';
    ctx.fillRect(0, 0, cw, ch);
  }
  /* 暗角（设置里可以关掉） */
  if (Settings().暗角) {
    const grd = ctx.createRadialGradient(cw / 2, ch / 2, Math.min(cw, ch) * 0.35, cw / 2, ch / 2, Math.max(cw, ch) * 0.72);
    grd.addColorStop(0, 'rgba(0,0,0,0)');
    grd.addColorStop(1, 'rgba(0,0,0,.5)');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, cw, ch);
  }
}

/* 夜战遮罩：没有夜视仪只剩角色周围一小圈可见；有夜视仪整屏可辨并带绿色夜视色调 */
function drawNightOverlay(ctx, w, cw, ch) {
  const cx = cw / 2, cy = ch / 2;
  if (hasNightVision()) {
    const grd = ctx.createRadialGradient(cx, cy, Math.min(cw, ch) * 0.2, cx, cy, Math.max(cw, ch) * 0.7);
    grd.addColorStop(0, 'rgba(54,150,96,.10)');
    grd.addColorStop(0.6, 'rgba(24,86,58,.16)');
    grd.addColorStop(1, 'rgba(4,16,10,.34)');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, cw, ch);
    return;
  }
  const radius = Math.max(cw, ch) * 0.42;
  const grd = ctx.createRadialGradient(cx, cy, Math.min(cw, ch) * 0.06, cx, cy, radius);
  grd.addColorStop(0, 'rgba(2,4,10,.22)');
  grd.addColorStop(0.28, 'rgba(2,4,10,.48)');
  grd.addColorStop(0.58, 'rgba(2,4,10,.82)');
  grd.addColorStop(1, 'rgba(1,2,4,.97)');
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, cw, ch);
}

function drawExtract(ctx, w) {
  const ex = w.extract;
  const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 320);
  ctx.beginPath();
  ctx.arc(ex.x, ex.y, ex.r, 0, 6.2832);
  ctx.fillStyle = 'rgba(110,231,168,' + (0.08 + 0.07 * pulse) + ')';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(126,226,168,' + (0.45 + 0.35 * pulse) + ')';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(ex.x, ex.y, ex.r * (0.4 + 0.12 * pulse), 0, 6.2832);
  ctx.strokeStyle = 'rgba(126,226,168,.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawLocks(ctx, w) {
  const T = w.T;
  for (const lk of w.locks) {
    if (lk.opened) continue;
    const r = lk.rect;
    const x = r.x * T, y = r.y * T, ww = r.w * T, hh = r.h * T;
    const near = lk === Raid.nearDoor;
    ctx.fillStyle = near ? 'rgba(214,150,54,.95)' : 'rgba(150,104,40,.9)';
    ctx.fillRect(x + 1, y + 1, ww - 2, hh - 2);
    ctx.strokeStyle = near ? '#ffe08a' : '#c08a3a';
    ctx.lineWidth = near ? 3 : 2;
    ctx.strokeRect(x + 1, y + 1, ww - 2, hh - 2);
    ctx.fillStyle = '#2a1c0a';
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🔒', x + ww / 2, y + hh / 2);
  }
}

function drawGroundItems(ctx, w) {
  for (const gi of w.ground) {
    const d = itemDef(gi.it.id);
    ctx.beginPath();
    ctx.arc(gi.x, gi.y, 12, 0, 6.2832);
    ctx.fillStyle = hexA(d.颜色 || '#8a8f98', 0.3);
    ctx.fill();
    ctx.strokeStyle = hexA(d.颜色 || '#8a8f98', 0.7);
    ctx.lineWidth = 1;
    ctx.stroke();
    const img = getTexImage(d.贴图);
    if (img) {
      drawItemFit(ctx, img, gi.x, gi.y, 30, 18);
    } else {
      ctx.font = '13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(d.图标 || '❓', gi.x, gi.y + 1);
    }
  }
}

/* 按图片比例塞进目标框，贴图不会拉变形 */
function drawItemFit(ctx, img, cx, cy, maxW, maxH) {
  const iw = img.naturalWidth || maxW;
  const ih = img.naturalHeight || maxH;
  const ar = iw / ih || 2;
  let dw = maxW, dh = maxW / ar;
  if (dh > maxH) { dh = maxH; dw = maxH * ar; }
  ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
}

function drawCrates(ctx, w) {
  for (const c of w.crates) {
    const reward = c.kind === 'reward';
    const near = c === Raid.nearCrate;
    const t = performance.now() / 500;
    if (reward) {
      const g = 0.5 + 0.5 * Math.sin(t * 3);
      ctx.beginPath();
      ctx.arc(c.x, c.y, 20 + g * 3, 0, 6.2832);
      ctx.fillStyle = 'rgba(226,180,90,' + (0.1 + 0.07 * g) + ')';
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(0,0,0,.3)';
    ctx.beginPath();
    ctx.ellipse(c.x, c.y + 8, 15, 6, 0, 0, 6.2832);
    ctx.fill();
    rr(ctx, c.x - 13, c.y - 12, 26, 22, 4);
    ctx.fillStyle = reward ? '#6a4a20' : '#4a3c2c';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = reward ? '#c9963f' : '#6b573f';
    ctx.stroke();
    /* 箱盖 */
    rr(ctx, c.x - 13, c.y - 12, 26, 7, 3);
    ctx.fillStyle = reward ? '#8a6329' : '#5c4a34';
    ctx.fill();
    if (reward) {
      ctx.fillStyle = '#e0b45a';
      ctx.fillRect(c.x - 2, c.y - 12, 4, 22);
      ctx.fillRect(c.x - 13, c.y - 2, 26, 3);
    } else {
      ctx.strokeStyle = 'rgba(0,0,0,.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(c.x - 13, c.y - 1); ctx.lineTo(c.x + 13, c.y - 1);
      ctx.stroke();
    }
    if (near) {
      ctx.beginPath();
      ctx.arc(c.x, c.y, 22, 0, 6.2832);
      ctx.strokeStyle = 'rgba(255,224,138,' + (0.5 + 0.4 * Math.sin(t * 6)) + ')';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
}

function drawGrenades(ctx, w) {
  for (const g of w.grenades) {
    const blink = g.fuse < 0.45 && Math.sin(performance.now() / 55) > 0;
    ctx.beginPath();
    ctx.arc(g.x, g.y, 5, 0, 6.2832);
    ctx.fillStyle = blink ? '#dfe86a' : '#5f7040';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#2a3320';
    ctx.stroke();
    const total = g.fuseMax || 1.2;
    const frac = 1 - clamp(g.fuse / total, 0, 1);
    ctx.beginPath();
    ctx.arc(g.x, g.y, 9, -Math.PI / 2, -Math.PI / 2 + frac * 6.2832);
    ctx.strokeStyle = '#ffd48a';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}

function drawBlasts(ctx, w) {
  for (const b of w.blasts) {
    const k = clamp(b.life / (b.lifeMax || 0.32), 0, 1);
    ctx.save();
    ctx.globalAlpha = k;
    const rr = b.r * (1.05 - 0.3 * k);
    const grd = ctx.createRadialGradient(b.x, b.y, rr * 0.2, b.x, b.y, rr);
    grd.addColorStop(0, 'rgba(255,236,160,.55)');
    grd.addColorStop(0.55, 'rgba(255,150,70,.35)');
    grd.addColorStop(1, 'rgba(255,100,40,0)');
    ctx.beginPath();
    ctx.arc(b.x, b.y, rr, 0, 6.2832);
    ctx.fillStyle = grd;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,200,120,.7)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }
}

function drawEnemy(ctx, e, w) {
  const col = e.def.颜色 || '#c9a06a';
  const bob = Math.sin(e.walk || 0) * 1.2;
  ctx.fillStyle = 'rgba(0,0,0,.32)';
  ctx.beginPath();
  ctx.ellipse(e.x, e.y + 7, e.r * 0.95, e.r * 0.45, 0, 0, 6.2832);
  ctx.fill();

  /* 燃烧状态：身上冒橙色光 */
  if (e.burn > 0) {
    const fl = 0.14 + 0.08 * Math.sin(performance.now() / 70);
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.r + 6, 0, 6.2832);
    ctx.fillStyle = 'rgba(255,140,60,' + fl.toFixed(3) + ')';
    ctx.fill();
  }
  /* 狙击手瞄准：朝玩家打一条红色虚线，看到就换位置 */
  if (e.aiming > 0 && w) {
    const p = w.player;
    if (lineClear(w, e.x, e.y, p.x, p.y)) {
      const a = 0.22 + 0.3 * Math.abs(Math.sin(performance.now() / 170));
      ctx.save();
      ctx.strokeStyle = 'rgba(255,90,90,' + a.toFixed(3) + ')';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([9, 7]);
      ctx.beginPath();
      ctx.moveTo(e.x, e.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      ctx.restore();
      ctx.beginPath();
      ctx.arc(e.x, e.y, 4, 0, 6.2832);
      ctx.fillStyle = 'rgba(255,110,110,.85)';
      ctx.fill();
    }
  }

  ctx.save();
  ctx.translate(e.x, e.y + bob);
  ctx.rotate(e.ang);
  /* 身体 */
  ctx.beginPath();
  ctx.arc(0, 0, e.r, 0, 6.2832);
  ctx.fillStyle = e.hurt > 0 ? '#ffe0d0' : col;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(0,0,0,.45)';
  ctx.stroke();
  /* 护甲：钢蓝色外圈 */
  const ea = typeof e.armor === 'number' ? e.armor
    : (e.def && typeof e.def.护甲 === 'number' ? e.def.护甲 : 0);
  if (ea > 0) {
    ctx.beginPath();
    ctx.arc(0, 0, e.r + 3, 0, 6.2832);
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = 'rgba(140,180,255,.6)';
    ctx.stroke();
  }
  /* 肩/头盔 */
  ctx.beginPath();
  ctx.arc(e.r * 0.15, 0, e.r * 0.62, -1.2, 1.2);
  ctx.fillStyle = hexA('#000000', 0.22);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(e.r * 0.45, 0, e.r * 0.34, 0, 6.2832);
  ctx.fillStyle = shade(col, 0.65);
  ctx.fill();
  /* 武器 */
  ctx.fillStyle = '#2a2f38';
  ctx.fillRect(e.r * 0.5, -1.6, e.r * 1.25, 3.2);
  ctx.restore();

  if (e.hp < e.maxhp) {
    const bw = e.r * 2.1;
    ctx.fillStyle = 'rgba(0,0,0,.6)';
    ctx.fillRect(e.x - bw / 2, e.y - e.r - 11, bw, 4);
    ctx.fillStyle = e.hp / e.maxhp > 0.5 ? '#c9d86a' : '#f0897a';
    ctx.fillRect(e.x - bw / 2, e.y - e.r - 11, bw * clamp(e.hp / e.maxhp, 0, 1), 4);
  }
  if (e.alert) {
    ctx.fillStyle = 'rgba(240,120,110,.9)';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('!', e.x, e.y - e.r - 16);
  }
}

function drawBullets(ctx, w) {
  for (const b of w.bullets) {
    const big = b.boomR;
    const col = b.own === 'p'
      ? (b.q ? bulletType(b.q).颜色 : (big ? '#ffb347' : '#ffe9a8'))
      : (b.home ? '#ffa6c8' : (b.sniper ? '#ff9090' : '#ff9a8a'));
    const len = big ? 0.024 : (b.pellet ? 0.008 : 0.014);
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x - b.vx * len, b.y - b.vy * len);
    ctx.lineWidth = big ? 5 : (b.pellet ? 1.4 : (b.sniper ? 3.2 : 2.5));
    ctx.strokeStyle = col;
    ctx.stroke();
    if (b.sniper) {
      ctx.beginPath();
      ctx.arc(b.x, b.y, 2.4, 0, 6.2832);
      ctx.fillStyle = '#ffd6d6';
      ctx.fill();
    }
  }
}

function drawPlayer(ctx, w) {
  const p = w.player;
  const bob = Math.sin(p.walk * 1.3) * 1.3;
  ctx.fillStyle = 'rgba(0,0,0,.35)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + 8, p.r * 1.0, p.r * 0.5, 0, 0, 6.2832);
  ctx.fill();

  if (w.muzzle > 0) {
    ctx.beginPath();
    ctx.arc(p.x + Math.cos(p.ang) * 22, p.y + Math.sin(p.ang) * 22, 9, 0, 6.2832);
    ctx.fillStyle = 'rgba(255,232,150,.6)';
    ctx.fill();
  }

  ctx.save();
  ctx.translate(p.x, p.y + bob);
  ctx.rotate(p.ang);
  /* 身体 */
  ctx.beginPath();
  ctx.arc(0, 0, p.r, 0, 6.2832);
  ctx.fillStyle = '#59617a';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#8fd8b0';
  ctx.stroke();
  /* 背心 */
  rr(ctx, -p.r * 0.75, -p.r * 0.7, p.r * 1.1, p.r * 1.4, 3);
  ctx.fillStyle = '#3f4658';
  ctx.fill();
  /* 头 */
  ctx.beginPath();
  ctx.arc(p.r * 0.5, 0, p.r * 0.42, 0, 6.2832);
  ctx.fillStyle = '#d9c7a6';
  ctx.fill();
  /* 枪 */
  const gtex = getTexImage(w.gun && w.gun.贴图);
  if (gtex) {
    drawItemFit(ctx, gtex, p.r * 1.5, 0, p.r * 2.4, p.r * 1.5);
  } else {
    ctx.fillStyle = '#2c313a';
    ctx.fillRect(p.r * 0.55, -2, p.r * 1.7, 4);
    ctx.fillStyle = '#4a525f';
    ctx.fillRect(p.r * 0.55, -2, p.r * 0.5, 4);
  }
  ctx.restore();

  if (w.reloading > 0) {
    const frac = 1 - clamp(w.reloading / (w.reloadTime || RELOAD_TIME), 0, 1);
    ctx.beginPath();
    ctx.arc(p.x, p.y, 30, -Math.PI / 2, -Math.PI / 2 + frac * 6.2832);
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#ffd48a';
    ctx.stroke();
    ctx.fillStyle = '#ffd48a';
    ctx.font = '12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('换弹…', p.x, p.y - 40);
  }
  if (w.prog > 0) {
    const frac = clamp(w.prog / EXTRACT_TIME, 0, 1);
    ctx.beginPath();
    ctx.arc(p.x, p.y, 24, -Math.PI / 2, -Math.PI / 2 + frac * 6.2832);
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#7ee2a8';
    ctx.stroke();
    ctx.fillStyle = '#7ee2a8';
    ctx.font = '12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('撤离中…', p.x, p.y - 34);
  }
  if (w.healing) {
    const h = w.healing;
    const frac = clamp(1 - h.time / (h.total || 1), 0, 1);
    ctx.beginPath();
    ctx.arc(p.x, p.y, 34, -Math.PI / 2, -Math.PI / 2 + frac * 6.2832);
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#8fe6c0';
    ctx.stroke();
    ctx.fillStyle = '#8fe6c0';
    ctx.font = '12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('使用 ' + h.def.名称 + ' ' + Math.max(0, h.time).toFixed(1) + 's', p.x, p.y - 46);
  }
}

function drawOverlaysWorld(ctx, w) {
  for (const f of w.fx) {
    ctx.globalAlpha = clamp(f.life * 3, 0, 1);
    ctx.fillStyle = f.color;
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.size, 0, 6.2832);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  for (const f of w.floaters) {
    ctx.globalAlpha = clamp(f.life * 1.6, 0, 1);
    ctx.fillStyle = f.color;
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(f.txt, f.x, f.y);
    ctx.globalAlpha = 1;
  }
}

function drawSticks(ctx) {
  for (const k in Raid.sticks) {
    const s = Raid.sticks[k];
    const R = Settings().摇杆半径 || 54;
    ctx.beginPath();
    ctx.arc(s.ox, s.oy, R, 0, 6.2832);
    ctx.strokeStyle = '#ffffff2e';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(s.ox + s.nx * s.mag * R, s.oy + s.ny * s.mag * R, 21, 0, 6.2832);
    ctx.fillStyle = s.kind === 'move' ? '#6ee7a84d' : '#ff9d6a59';
    ctx.fill();
    ctx.strokeStyle = s.kind === 'move' ? '#6ee7a8aa' : '#ff9d6aaa';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

function drawMinimap(ctx, w, cw, ch) {
  if (!w.mini) return;
  const mh = Math.round(MINI_W * w.H / w.W);
  const x0 = cw - MINI_W - 10;
  const y0 = 84;
  ctx.save();
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = 'rgba(6,8,11,.68)';
  rr(ctx, x0 - 3, y0 - 3, MINI_W + 6, mh + 6, 6);
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,140,170,.4)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(w.mini, x0, y0, MINI_W, mh);
  ctx.restore();

  const sx = MINI_W / w.W, sy = mh / w.H;
  const toX = wx => x0 + (wx / w.T) * sx;
  const toY = wy => y0 + (wy / w.T) * sy;

  /* 撤离点 */
  ctx.beginPath();
  ctx.arc(toX(w.extract.x), toY(w.extract.y), 3.5, 0, 6.2832);
  ctx.fillStyle = '#7ee2a8';
  ctx.fill();

  /* 箱子 */
  for (const c of w.crates) {
    ctx.fillStyle = c.kind === 'reward' ? '#ffcf6a' : '#c9b489';
    ctx.fillRect(toX(c.x) - 1, toY(c.y) - 1, 2.4, 2.4);
  }
  /* 未打开的锁门 */
  for (const lk of w.locks) {
    if (lk.opened) continue;
    const cx = (lk.rect.x + lk.rect.w / 2) * w.T;
    const cy = (lk.rect.y + lk.rect.h / 2) * w.T;
    ctx.fillStyle = '#e0a03a';
    ctx.fillRect(toX(cx) - 1.5, toY(cy) - 1.5, 3, 3);
  }

  /* 敌人：除非很近或者已经发现你，否则不显示 */
  const p = w.player;
  for (const e of w.enemies) {
    const dd = distXY(e.x, e.y, p.x, p.y);
    if (!e.alert && dd > 620) continue;
    ctx.beginPath();
    ctx.arc(toX(e.x), toY(e.y), 2.2, 0, 6.2832);
    ctx.fillStyle = e.alert ? '#ff6b5a' : '#a06050';
    ctx.fill();
  }

  /* 自己 */
  ctx.beginPath();
  ctx.arc(toX(p.x), toY(p.y), 3, 0, 6.2832);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(toX(p.x), toY(p.y));
  ctx.lineTo(toX(p.x) + Math.cos(p.ang) * 7, toY(p.y) + Math.sin(p.ang) * 7);
  ctx.strokeStyle = '#8fd8b0';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}
