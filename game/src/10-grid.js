/* ===========================================================
   10-grid.js — 占格容器逻辑（与渲染无关）
   =========================================================== */

class Grid {
  constructor(w, h) {
    this.w = Math.max(1, w | 0);
    this.h = Math.max(1, h | 0);
    this.items = [];
    this.id = '';
  }
  /* 该位置能否放下（忽略 ignore 指定的物品） */
  fits(it, x, y, ignore) {
    const s = itemSize(it);
    if (x < 0 || y < 0 || x + s.w > this.w || y + s.h > this.h) return false;
    for (const o of this.items) {
      if (o === ignore) continue;
      const q = itemSize(o);
      if (x < o.x + q.w && x + s.w > o.x && y < o.y + q.h && y + s.h > o.y) return false;
    }
    return true;
  }
  findSpot(it) {
    for (let y = 0; y + 1 <= this.h; y++) {
      for (let x = 0; x + 1 <= this.w; x++) {
        if (this.fits(it, x, y)) return { x: x, y: y };
      }
    }
    return null;
  }
  /* 自动找位放进去，放不下返回 false（物品不进容器） */
  addAuto(it) {
    let spot = this.findSpot(it);
    if (!spot) {
      const old = it.rot;
      it.rot = old ? 0 : 1;
      spot = this.findSpot(it);
      if (!spot) it.rot = old;
    }
    if (!spot) return false;
    it.x = spot.x;
    it.y = spot.y;
    this.items.push(it);
    return true;
  }
  remove(it) {
    const i = this.items.indexOf(it);
    if (i >= 0) this.items.splice(i, 1);
    return it;
  }
  count() { return this.items.length; }
  value() { return this.items.reduce((a, it) => a + itemPrice(it), 0); }
}

/* 全局容器注册表：仓库 / 背包 / 当前搜刮中的箱子 */
const Grids = { stash: null, bag: null, pouch: null, safe: null, loot: null };
function getGrid(id) { return Grids[id] || null; }
function gridLabel(id) {
  return id === 'stash' ? '仓库' : id === 'bag' ? '背包'
    : id === 'pouch' ? '弹药袋' : id === 'safe' ? '保险箱'
      : id === 'loot' ? '箱内物资' : id;
}

/* 转移一件物品到另一个容器 */
function transferItem(srcGrid, it, dstGrid) {
  if (!dstGrid) return false;
  srcGrid.remove(it);
  if (dstGrid.addAuto(it)) return true;
  srcGrid.addAuto(it);
  return false;
}

/* 按掉落表生成一个装满东西的箱子 */
function rollLoot(tableId) {
  const t = Loot[tableId] || Loot['loot_common'];
  const size = (t && t.尺寸) || [5, 5];
  const g = new Grid(size[0], size[1]);
  g.genTable = tableId;
  if (!t) return g;
  const entries = t.掉落.slice();
  /* 打乱顺序，让先放进来的东西位置随机些 */
  for (let i = entries.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = entries[i]; entries[i] = entries[j]; entries[j] = tmp;
  }
  for (const e of entries) {
    if (!Items[e.物品]) continue;
    if (Math.random() > (e.几率 == null ? 1 : e.几率)) continue;
    const n = randInt(e.数量 ? e.数量[0] : 1, e.数量 ? e.数量[1] : 1);
    for (let k = 0; k < n; k++) g.addAuto(mkItem(e.物品));
  }
  return g;
}

const BAG_DEFAULT = [4, 3];
function bagCapacity() {
  const id = Save.data && Save.data.equipped.bag;
  const d = id ? Items[id] : null;
  const c = d && d.容量;
  return c && c.length === 2 ? c : BAG_DEFAULT;
}

/* ---------------- 装备槽 ---------------- */
const EQUIP_SLOTS = [
  { key: 'gun', label: '主武器' },
  { key: 'gun2', label: '副武器' },
  { key: 'armor', label: '护甲' },
  { key: 'helmet', label: '头盔' },
  { key: 'bag', label: '背包' },
  { key: 'pouch', label: '弹药袋' },
  { key: 'safe', label: '保险箱' }
];
const CAT_TO_SLOTS = {
  武器: ['gun', 'gun2'], 护甲: ['armor'], 头盔: ['helmet'],
  背包: ['bag'], 弹药袋: ['pouch'], 保险箱: ['safe']
};
function slotOfItem(def) { return CAT_TO_SLOTS[def.类别] || null; }
function equippedId(key) { return Save.data.equipped[key] || null; }
function activeGunSlot() {
  const eq = Save.data.equipped;
  if (eq.gun && !eq.gun2) return 'gun';
  if (!eq.gun && eq.gun2) return 'gun2';
  return Save.data.activeGun === 'gun2' ? 'gun2' : 'gun';
}
function activeGunId() { return Save.data.equipped[activeGunSlot()]; }
function pouchCapacity() {
  const id = Save.data.equipped.pouch;
  const d = id ? Items[id] : null;
  const c = d && d.容量;
  return c && c.length === 2 ? c : null;
}
function safeCapacity() {
  const id = Save.data.equipped.safe;
  const d = id ? Items[id] : null;
  const c = d && d.容量;
  return c && c.length === 2 ? c : null;
}

/* ---------------- 仓库扩建 ---------------- */
const STASH_LEVELS = [
  { w: 10, h: 12, cost: 0 },
  { w: 12, h: 14, cost: 12000 },
  { w: 14, h: 16, cost: 30000 },
  { w: 16, h: 18, cost: 60000 },
  { w: 18, h: 20, cost: 110000 }
];
function stashLevel() {
  return clamp((Save.data && Save.data.stashLevel) | 0, 0, STASH_LEVELS.length - 1);
}
function stashDims() {
  const l = STASH_LEVELS[stashLevel()];
  return [l.w, l.h];
}
