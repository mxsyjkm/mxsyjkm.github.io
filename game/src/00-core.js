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

/* ---------------- 设置 / 键位 ---------------- */
const DEFAULT_SETTINGS = {
  音量: 70, 画质: '高', 粒子: true, 暗角: true, 小地图: true,
  摇杆半径: 54, 摇杆死区: 18, 震动: false,
  键位: {
    上: 'w', 下: 's', 左: 'a', 右: 'd',
    换弹: 'r', 背包: 'tab', 交互: 'e', 开门: 'f',
    手雷: 'g', 治疗: 'h', 主武器: '1', 副武器: '2', 关闭: 'escape'
  }
};
const KEY_ACTION_ORDER = [
  ['上', '向上移动'], ['下', '向下移动'], ['左', '向左移动'], ['右', '向右移动'],
  ['换弹', '换弹'], ['背包', '背包'], ['交互', '搜索 / 交互'], ['开门', '开锁门'],
  ['手雷', '投掷道具'], ['治疗', '使用医疗'], ['主武器', '主武器'], ['副武器', '副武器'], ['关闭', '关闭面板']
];
function defaultSettings() {
  return {
    音量: DEFAULT_SETTINGS.音量, 画质: DEFAULT_SETTINGS.画质,
    粒子: DEFAULT_SETTINGS.粒子, 暗角: DEFAULT_SETTINGS.暗角, 小地图: DEFAULT_SETTINGS.小地图,
    摇杆半径: DEFAULT_SETTINGS.摇杆半径, 摇杆死区: DEFAULT_SETTINGS.摇杆死区, 震动: DEFAULT_SETTINGS.震动,
    键位: Object.assign({}, DEFAULT_SETTINGS.键位)
  };
}
function normalizeSettings(s) {
  const d = defaultSettings();
  if (!s || typeof s !== 'object') return d;
  if (typeof s.音量 === 'number' && isFinite(s.音量)) d.音量 = clamp(Math.round(s.音量), 0, 100);
  if (s.画质 === '高' || s.画质 === '中' || s.画质 === '低') d.画质 = s.画质;
  for (const k of ['粒子', '暗角', '小地图', '震动']) {
    if (typeof s[k] === 'boolean') d[k] = s[k];
  }
  if (typeof s.摇杆半径 === 'number' && isFinite(s.摇杆半径)) d.摇杆半径 = clamp(Math.round(s.摇杆半径), 36, 84);
  if (typeof s.摇杆死区 === 'number' && isFinite(s.摇杆死区)) d.摇杆死区 = clamp(Math.round(s.摇杆死区), 8, 48);
  if (s.键位 && typeof s.键位 === 'object') {
    for (const k in d.键位) {
      if (typeof s.键位[k] === 'string') d.键位[k] = s.键位[k].toLowerCase();
    }
  }
  return d;
}
function Settings() {
  if (!Save.data) return defaultSettings();
  if (!Save.data.settings) Save.data.settings = defaultSettings();
  return Save.data.settings;
}
function actionKey(action) {
  const keys = Settings().键位 || {};
  return String(keys[action] || '').toLowerCase();
}
/* 键盘 key 名称 -> 绑定的动作名（没绑定返回 null） */
function keyToAction(key) {
  const k = String(key || '').toLowerCase();
  if (!k) return null;
  const keys = Settings().键位 || {};
  for (const a in keys) if (keys[a] === k) return a;
  return null;
}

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
      history: [],
      settings: defaultSettings(),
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
    if (!Array.isArray(d.history)) d.history = [];
    d.history = d.history.filter(h => h && typeof h === 'object').slice(0, 30);
    d.settings = normalizeSettings(d.settings);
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

/* 战绩历史：只保留最近 30 条 */
function pushHistory(rec) {
  if (!Save.data) return;
  if (!Array.isArray(Save.data.history)) Save.data.history = [];
  Save.data.history.unshift(rec);
  if (Save.data.history.length > 30) Save.data.history.length = 30;
}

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
