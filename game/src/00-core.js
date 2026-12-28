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
  return it;
}
function cloneItem(o) {
  const it = mkItem(o.id, o.rot);
  if (typeof o.n === 'number') it.n = o.n;
  return it;
}
function itemSize(it) {
  const s = itemDef(it.id).尺寸 || [1, 1];
  return it.rot ? { w: s[1], h: s[0] } : { w: s[0], h: s[1] };
}
function itemPrice(it) {
  const d = itemDef(it.id);
  const base = d.价格 || 0;
  /* 弹药按剩余发数折价 */
  if (typeof d.数量 === 'number' && typeof it.n === 'number') {
    return Math.round(base * clamp(it.n, 0, d.数量) / d.数量);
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
      equipped: { gun: 'pm_pistol', gun2: null, armor: null, bag: 'pouch', pouch: null },
      activeGun: 'gun',
      mags: {},
      stash: [],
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
    if (!d || typeof d !== 'object') d = this.fresh();
    if (!d.stats) d.stats = { raids: 0, kills: 0, extracts: 0, deaths: 0 };
    if (!d.equipped) d.equipped = { gun: null, gun2: null, armor: null, bag: null, pouch: null };
    if (d.equipped.gun2 === undefined) d.equipped.gun2 = null;
    if (d.equipped.pouch === undefined) d.equipped.pouch = null;
    if (!d.activeGun) d.activeGun = 'gun';
    if (!d.mags || typeof d.mags !== 'object') d.mags = {};
    if (!Array.isArray(d.stash)) d.stash = [];
    if (!Array.isArray(d.bag)) d.bag = [];
    this.data = d;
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
    return o;
  });
}
function deserInto(g, arr) {
  for (const r of (arr || [])) {
    if (!r || !Items[r.id]) continue;
    const it = mkItem(r.id, r.rot);
    if (typeof r.n === 'number') it.n = r.n;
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
