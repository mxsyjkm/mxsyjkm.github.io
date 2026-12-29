/* ===========================================================
   00-core.js — 数据注册 / 存档 / 小工具
   =========================================================== */
'use strict';

const DATA = window.GAME_DATA || { items: [], enemies: [], loot: [], maps: [], market: {} };

const Items = Object.create(null);
const Enemies = Object.create(null);
const Loot = Object.create(null);
const Maps = Object.create(null);
for (const d of DATA.items) Items[d.id] = d;
for (const d of DATA.enemies) Enemies[d.id] = d;
for (const d of DATA.loot) Loot[d.id] = d;
for (const d of DATA.maps) Maps[d.id] = d;
const Market = DATA.market || { 出售: [], 回收系数: 0.6 };

const $ = (s, r) => (r || document).querySelector(s);
function el(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
}
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
const distXY = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);
const pad2 = n => (n < 10 ? '0' + n : '' + n);

let __uid = 0;
const uid = () => ++__uid;

function hexA(hex, a) {
  let h = (hex || '#888888').replace('#', '');
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const n = parseInt(h, 16) || 0;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
const money = n => '¥' + Math.round(n).toLocaleString('en-US');

/* ---------------- 物品 ---------------- */
const FALLBACK_DEF = { 名称: '未知物品', 类别: '其他', 尺寸: [1, 1], 价格: 0, 图标: '❓', 颜色: '#8a8f98' };
function itemDef(id) { return Items[id] || FALLBACK_DEF; }
function mkItem(id, rot) {
  const it = { uid: uid(), id: id, rot: rot ? 1 : 0 };
  const d = Items[id];
  if (d && typeof d.数量 === 'number') it.n = d.数量;   // 弹药带剩余发数
  if (d && typeof d.耐久 === 'number') it.u = d.耐久;   // 钥匙剩余使用次数
  if (d && d.类别 === '武器') it.mods = [];              // 武器配件 id 列表
  return it;
}
function cloneItem(o) {
  const it = mkItem(o.id, o.rot);
  if (typeof o.n === 'number') it.n = o.n;
  if (typeof o.u === 'number') it.u = o.u;
  if (Array.isArray(o.mods)) it.mods = o.mods.slice();
  return it;
}
function itemSize(it) {
  const s = itemDef(it.id).尺寸 || [1, 1];
  return it.rot ? { w: s[1], h: s[0] } : { w: s[0], h: s[1] };
}
function itemPrice(it) {
  const d = itemDef(it.id);
  let base = d.价格 || 0;
  /* 弹药按剩余发数折价 */
  if (typeof d.数量 === 'number' && typeof it.n === 'number') {
    base = Math.round(base * clamp(it.n, 0, d.数量) / d.数量);
  } else if (typeof d.耐久 === 'number' && typeof it.u === 'number') {
    /* 钥匙按剩余使用次数折价 */
    base = Math.round(base * clamp(it.u, 0, d.耐久) / d.耐久);
  }
  /* 枪上的配件算进枪的总价 */
  if (Array.isArray(it.mods)) {
    for (const id of it.mods) {
      const a = Items[id];
      if (a) base += a.价格 || 0;
    }
  }
  return base;
}
function sellPrice(it) { return Math.max(1, Math.round(itemPrice(it) * (Market.回收系数 || 0.6))); }

/* ---------------- 存档 ---------------- */
const SAVE_KEY = 'shihuang_save_v1';
const Save = {
  data: null,
  fresh() {
    return {
      v: 1,
      money: 12000,
      stats: { raids: 0, kills: 0, extracts: 0, deaths: 0 },
      equipped: { gun: 'pm_pistol', gun2: null, armor: null, bag: 'pouch', pouch: null, safe: null },
      activeGun: 'gun',
      mags: {},
      gunMods: { gun: [], gun2: [] },
      stashLevel: 0,
      stash: [],
      safe: [],
      bag: [
        { id: 'bandage', rot: 0, x: 0, y: 0 },
        { id: 'bandage', rot: 0, x: 1, y: 0 },
        { id: 'ammo_9mm', rot: 0, x: 2, y: 0 }
      ]
    };
  },
  load() {
    let d = null;
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) d = JSON.parse(raw);
    } catch (e) { d = null; }
    this.data = this.normalize(d);
    return this.data;
  },
  /* 旧存档 / 导入存档统一补齐字段，避免缺字段导致界面报错 */
  normalize(d) {
    if (!d || typeof d !== 'object' || Array.isArray(d)) d = this.fresh();
    if (!d.stats || typeof d.stats !== 'object') d.stats = {};
    for (const k of ['raids', 'kills', 'extracts', 'deaths']) {
      if (typeof d.stats[k] !== 'number' || !isFinite(d.stats[k])) d.stats[k] = 0;
    }
    if (!d.equipped || typeof d.equipped !== 'object') d.equipped = {};
    for (const k of ['gun', 'gun2', 'armor', 'bag', 'pouch', 'safe']) {
      if (d.equipped[k] === undefined) d.equipped[k] = null;
    }
    if (typeof d.money !== 'number' || !isFinite(d.money)) d.money = 12000;
    if (!d.activeGun) d.activeGun = 'gun';
    if (!d.mags || typeof d.mags !== 'object') d.mags = {};
    if (!d.gunMods || typeof d.gunMods !== 'object') d.gunMods = {};
    for (const k of ['gun', 'gun2']) {
      if (!Array.isArray(d.gunMods[k])) d.gunMods[k] = [];
    }
    if (typeof d.stashLevel !== 'number' || !isFinite(d.stashLevel) || d.stashLevel < 0) d.stashLevel = 0;
    if (!Array.isArray(d.stash)) d.stash = [];
    if (!Array.isArray(d.bag)) d.bag = [];
    if (!Array.isArray(d.pouch)) d.pouch = [];
    if (!Array.isArray(d.safe)) d.safe = [];
    if (typeof d.v !== 'number') d.v = 1;
    return d;
  },
  flush() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.data)); } catch (e) {}
  },
  reset() {
    try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
    this.data = this.fresh();
    this.flush();
  }
};

/* 网格序列化：只存 id / 旋转 / 坐标 / 剩余发数，尺寸由数据文件决定 */
function serGrid(g) {
  return g.items.map(it => {
    const o = { id: it.id, rot: it.rot ? 1 : 0, x: it.x, y: it.y };
    if (typeof it.n === 'number') o.n = it.n;
    if (typeof it.u === 'number') o.u = it.u;
    if (Array.isArray(it.mods) && it.mods.length) o.mods = it.mods.slice();
    return o;
  });
}
function deserInto(g, arr) {
  for (const r of (arr || [])) {
    if (!r || !Items[r.id]) continue;
    const it = mkItem(r.id, r.rot);
    if (typeof r.n === 'number') it.n = r.n;
    if (typeof r.u === 'number') it.u = r.u;
    if (Array.isArray(r.mods)) it.mods = r.mods.slice();
    if (typeof r.x === 'number' && g.fits(it, r.x, r.y)) { it.x = r.x; it.y = r.y; g.items.push(it); }
    else g.addAuto(it);
  }
}

/* ---------------- 提示 ---------------- */
let toastTimer = 0;
function toast(msg) {
  const t = $('#toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), 1600);
}
