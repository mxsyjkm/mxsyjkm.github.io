/* ===========================================================
   20-inventory-ui.js — 格子渲染 / 拖拽 / 物品操作
   =========================================================== */

const App = { screen: 'shelter', page: 'home', selected: null, mapSel: null };

/* 渲染一个格子容器 */
function gridPanel(grid, gridId, label, cs, compact) {
  if (!grid) return el('div', 'gp');
  const wrap = el('div', 'gp');
  const head = el('div', 'gp-head',
    `<span>${label}</span><span>${grid.w}×${grid.h}` +
    (compact ? '' : ` · ${grid.items.length} 件 · ${money(grid.value())}`) + '</span>');
  const body = el('div', 'gp-body');
  body.dataset.gridId = gridId;
  body.dataset.cs = cs;
  body.style.width = grid.w * cs + 'px';
  body.style.height = grid.h * cs + 'px';
  body.style.backgroundSize = cs + 'px ' + cs + 'px';
  const layer = el('div', 'gp-items');
  for (const it of grid.items) {
    const s = itemSize(it);
    const d = itemDef(it.id);
    const box = el('div', 'it');
    box.dataset.uid = it.uid;
    box.style.cssText =
      'left:' + (it.x * cs + 1) + 'px;top:' + (it.y * cs + 1) + 'px;' +
      'width:' + (s.w * cs - 2) + 'px;height:' + (s.h * cs - 2) + 'px;' +
      '--cs:' + cs + 'px;--c:' + (d.颜色 || '#8a8f98') + ';' +
      'background:' + hexA(d.颜色, 0.2) + ';border-color:' + hexA(d.颜色, 0.8) + ';';
    const tex = itemTexture(d);
    let html = tex ? `<img class="it-tex" src="${tex}" alt="">` : `<div class="ic">${d.图标 || ''}</div>`;
    if (typeof it.n === 'number') html += `<div class="nm">${it.n}发</div>`;
    else if (typeof it.u === 'number') html += `<div class="nm">${it.u}次</div>`;
    else if (cs >= 30 && (s.w * cs >= 60)) html += `<div class="nm">${d.名称}</div>`;
    if (Array.isArray(it.mods) && it.mods.length) html += `<span class="it-badge">🔧${it.mods.length}</span>`;
    box.innerHTML = html;
    layer.appendChild(box);
  }
  body.appendChild(layer);
  wrap.appendChild(head);
  wrap.appendChild(body);
  return wrap;
}

/* ---------------- 拖拽 ---------------- */
let drag = null;
let lastTap = null;

function onPointerDown(e) {
  if (e.button !== undefined && e.button > 0) return;
  if (drag) return;
  const box = e.target.closest ? e.target.closest('.it') : null;
  if (!box) return;
  const body = box.closest('.gp-body');
  if (!body) return;
  const grid = getGrid(body.dataset.gridId);
  if (!grid) return;
  const it = grid.items.find(o => String(o.uid) === box.dataset.uid);
  if (!it) return;
  const r = box.getBoundingClientRect();
  drag = {
    grid: grid, gridId: body.dataset.gridId, it: it, box: box,
    sx: e.clientX, sy: e.clientY,
    gx: e.clientX - r.left, gy: e.clientY - r.top,
    cs: +body.dataset.cs, moved: false,
    from: { x: it.x, y: it.y, rot: it.rot }
  };
  e.preventDefault();
  document.addEventListener('pointermove', onPointerMove, { passive: false });
  document.addEventListener('pointerup', onPointerUp);
  document.addEventListener('pointercancel', onPointerUp);
}

function onPointerMove(e) {
  if (!drag) return;
  if (!drag.moved) {
    if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 7) return;
    drag.moved = true;
    drag.grid.remove(drag.it);
    const d = itemDef(drag.it.id);
    const s = itemSize(drag.it);
    const g = el('div', 'it ghost');
    g.style.cssText =
      'width:' + s.w * drag.cs + 'px;height:' + s.h * drag.cs + 'px;' +
      '--cs:' + drag.cs + 'px;--c:' + (d.颜色 || '#8a8f98') + ';' +
      'background:' + hexA(d.颜色, 0.4) + ';border-color:' + hexA(d.颜色, 0.95) + ';';
    g.innerHTML = `<div class="ic">${d.图标 || ''}</div><div class="nm">${d.名称}</div>`;
    document.body.appendChild(g);
    drag.ghost = g;
    App.selected = null;
    refresh();
  }
  const g = drag.ghost;
  if (g) {
    g.style.left = e.clientX - drag.gx + 'px';
    g.style.top = e.clientY - drag.gy + 'px';
  }
  e.preventDefault();
}

function onPointerUp(e) {
  document.removeEventListener('pointermove', onPointerMove);
  document.removeEventListener('pointerup', onPointerUp);
  document.removeEventListener('pointercancel', onPointerUp);
  const d0 = drag;
  drag = null;
  if (!d0) return;
  if (d0.ghost) d0.ghost.remove();

  if (!d0.moved) {
    /* 双击 / 双点：打开容器时直接在背包和箱子之间移动 */
    const now = performance.now();
    const key = d0.gridId + ':' + d0.it.uid;
    if (lastTap && lastTap.key === key && now - lastTap.t < 350) {
      lastTap = null;
      if (tryDoubleMove(d0.gridId, d0.it)) return;
    } else {
      lastTap = { key: key, t: now };
    }
    App.selected = { gridId: d0.gridId, uid: d0.it.uid };
    renderActions();
    return;
  }

  let placed = false;
  const target = document.elementFromPoint(e.clientX, e.clientY);
  const body = target && target.closest ? target.closest('.gp-body') : null;
  if (body) {
    const g2 = getGrid(body.dataset.gridId);
    const cs2 = +body.dataset.cs;
    if (g2) {
      const rect = body.getBoundingClientRect();
      const cx = Math.round((e.clientX - rect.left - d0.gx) / cs2);
      const cy = Math.round((e.clientY - rect.top - d0.gy) / cs2);
      if (g2.fits(d0.it, cx, cy)) {
        d0.it.x = cx; d0.it.y = cy;
        g2.items.push(d0.it);
        placed = true;
      }
    }
  }
  if (!placed) {
    if (d0.grid.fits(d0.it, d0.from.x, d0.from.y)) {
      d0.it.x = d0.from.x; d0.it.y = d0.from.y;
      d0.grid.items.push(d0.it);
    } else {
      d0.grid.addAuto(d0.it);
    }
  }
  App.selected = null;
  refresh();
}

/* ---------------- 选中后的操作条 ---------------- */
function selectedItem() {
  const sel = App.selected;
  if (!sel) return null;
  const g = getGrid(sel.gridId);
  if (!g) return null;
  const it = g.items.find(o => String(o.uid) === String(sel.uid));
  return it ? { grid: g, gridId: sel.gridId, it: it } : null;
}

/* 选中物品后点目标格子：能放就移动；同容器按点击格移动，跨容器也能放 */
function tryMoveSelectedToCell(grid, cx, cy) {
  const cur = selectedItem();
  if (!cur || !grid) return false;
  const it = cur.it;
  const same = cur.grid === grid;
  if (!grid.fits(it, cx, cy, same ? it : null)) return false;
  if (same) {
    it.x = cx;
    it.y = cy;
  } else {
    cur.grid.remove(it);
    it.x = cx;
    it.y = cy;
    grid.items.push(it);
  }
  App.selected = null;
  refresh();
  return true;
}

/* 空网格点击：把手里的选中物品放到点中的格子（拖拽/滚动时不会触发） */
function onGridClick(e) {
  if (e.button !== undefined && e.button > 0) return;
  const target = e.target;
  if (!target || !target.closest || target.closest('.it')) return;
  const body = target.closest('.gp-body');
  if (!body || !App.selected) return;
  const grid = getGrid(body.dataset.gridId);
  if (!grid) return;
  const r = body.getBoundingClientRect();
  const cs = +body.dataset.cs || 1;
  const cx = clamp(Math.floor((e.clientX - r.left) / cs), 0, grid.w - 1);
  const cy = clamp(Math.floor((e.clientY - r.top) / cs), 0, grid.h - 1);
  if (tryMoveSelectedToCell(grid, cx, cy)) e.preventDefault();
}

function renderActions() {
  const bar = $('#actionbar');
  if (!bar) return;
  bar.innerHTML = '';
  const cur = selectedItem();
  if (!cur) {
    App.selected = null;
    bar.classList.add('hidden');
    return;
  }
  const it = cur.it, d = itemDef(it.id), sz = itemSize(it);
  bar.classList.remove('hidden');
  bar.appendChild(el('div', 'act-info',
    `<b>${d.图标 || ''} ${d.名称}</b><span>${sz.w}×${sz.h} · ${d.类别}` +
    (typeof it.n === 'number' ? ` · 剩 ${it.n} 发` : '') +
    ` · ${money(itemPrice(it))}</span>`));

  const row = el('div', 'act-btns');
  const add = (label, fn, cls) => {
    const b = el('button', 'btn ' + (cls || ''), label);
    b.onclick = fn;
    row.appendChild(b);
  };

  if (sz.w !== sz.h) add('旋转', () => rotateItem(cur.grid, it));
  if (d.类别 === '医疗' && Raid.world) add('使用', () => useMed(cur.grid, it), 'primary');
  if (d.类别 === '道具' && d.爆炸伤害 && Raid.world &&
      cur.gridId !== 'loot' && cur.gridId !== 'stash') {
    add('投掷', () => throwGrenadeFromItem(cur.grid, it), 'primary');
  }

  const equipable = ['武器', '护甲', '头盔', '背包', '弹药袋', '保险箱'].indexOf(d.类别) >= 0;

  if (Raid.world) {
    if (cur.gridId === 'loot') add('⇄ 收进背包', () => quickMove(cur.grid, it, Grids.bag), 'primary');
    if (cur.gridId === 'loot' && Grids.safe) add('⇄ 放进保险箱', () => quickMove(cur.grid, it, Grids.safe));
    if (cur.gridId === 'bag' && Grids.loot) add('⇄ 放进箱子', () => quickMove(cur.grid, it, Grids.loot));
    if (cur.gridId === 'bag' && Grids.safe) add('⇄ 放进保险箱', () => quickMove(cur.grid, it, Grids.safe));
    if (cur.gridId === 'safe') add('⇄ 放回背包', () => quickMove(cur.grid, it, Grids.bag), 'primary');
    if (cur.gridId === 'bag' && d.类别 === '弹药' && Grids.pouch) {
      add('⇄ 装进弹药袋', () => quickMove(cur.grid, it, Grids.pouch), 'primary');
    }
    if (cur.gridId === 'pouch') add('⇄ 放回背包', () => quickMove(cur.grid, it, Grids.bag), 'primary');
    if ((cur.gridId === 'bag' || cur.gridId === 'safe') && equipable) add('装备', () => equipItem(cur.grid, it));
    if (cur.gridId === 'bag' || cur.gridId === 'pouch') add('丢在地上', () => dropSelected(cur.grid, it), 'sell');
  } else {
    if (cur.gridId === 'stash') add('⇄ 移到背包', () => quickMove(cur.grid, it, Grids.bag), 'primary');
    if (cur.gridId === 'stash' && Grids.safe) add('⇄ 放进保险箱', () => quickMove(cur.grid, it, Grids.safe));
    if (cur.gridId === 'bag') add('⇄ 存进仓库', () => quickMove(cur.grid, it, Grids.stash), 'primary');
    if (cur.gridId === 'bag' && Grids.safe) add('⇄ 放进保险箱', () => quickMove(cur.grid, it, Grids.safe));
    if (cur.gridId === 'safe') add('⇄ 存进仓库', () => quickMove(cur.grid, it, Grids.stash), 'primary');
    if (cur.gridId === 'safe') add('⇄ 移到背包', () => quickMove(cur.grid, it, Grids.bag));
    if (cur.gridId === 'pouch') add('⇄ 放回背包', () => quickMove(cur.grid, it, Grids.bag), 'primary');
    if (equipable) add('装备', () => equipItem(cur.grid, it));
    if (d.类别 === '武器') add('改装', () => openModPanel({ type: 'item', gridId: cur.gridId, uid: it.uid }));
    add('卖出 ' + money(sellPrice(it)), () => sellSelected(), 'sell');
  }
  add('取消', () => { App.selected = null; renderActions(); });

  bar.appendChild(row);
}

/* ---------------- 具体操作 ---------------- */
function rotateItem(g, it) {
  const old = it.rot;
  it.rot = old ? 0 : 1;
  if (g.fits(it, it.x, it.y, it)) { refresh(); return; }
  it.x = null; it.y = null;
  const spot = g.findSpot(it);
  if (spot) { it.x = spot.x; it.y = spot.y; }
  else { it.rot = old; toast('这里转不开'); }
  refresh();
}

function quickMove(src, it, dst) {
  if (!dst) return toast('目标容器不存在');
  if (transferItem(src, it, dst)) { App.selected = null; refresh(); }
  else toast(gridLabel(dst.id) + ' 放不下了');
}

/* 快捷键：仓库 ↔ 背包，把当前选中的物品挪到另一边 */
function quickMoveSelectedToOpposite() {
  const cur = selectedItem();
  if (!cur) return toast('先点选仓库或背包里的一件物品');
  if (Raid.world) return toast('行动中请用面板里的按钮');
  let dst = null;
  if (cur.gridId === 'stash') dst = Grids.bag;
  else if (cur.gridId === 'bag') dst = Grids.stash;
  if (!dst) return toast('这件物品不在仓库或背包里');
  quickMove(cur.grid, cur.it, dst);
}

/* 避难所键盘快捷键（行动中的按键在 30-raid.js 的 setupKeyboard） */
function setupInventoryKeys() {
  if (App.kbBound) return;
  App.kbBound = true;
  window.addEventListener('keydown', e => {
    if (e.defaultPrevented) return;
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    if (Raid.on || Raid.world) return;
    if (App.page !== 'home') return;
    const modal = $('#modal');
    if (modal && !modal.classList.contains('hidden')) return;
    if (keyToAction(e.key) !== '转移') return;
    e.preventDefault();
    quickMoveSelectedToOpposite();
  });
}

/* 容器打开时双击物品：箱子 ↔ 背包 直接移动 */
function tryDoubleMove(gridId, it) {
  if (!Raid.world || !Raid.panel || !Grids.loot) return false;
  const src = getGrid(gridId);
  if (!src || !it) return false;
  let dst = null;
  if (gridId === 'loot') dst = Grids.bag;
  else if (gridId === 'bag') dst = Grids.loot;
  else if (gridId === 'safe' || gridId === 'pouch') dst = Grids.bag;
  if (!dst) return false;
  if (!transferItem(src, it, dst)) {
    toast(gridLabel(dst.id) + ' 放不下了');
    return false;
  }
  App.selected = null;
  toast('移动到 ' + gridLabel(dst.id));
  refresh();
  return true;
}

function useMed(g, it) {
  const d = itemDef(it.id);
  const p = Raid.world && Raid.world.player;
  if (!p) return toast('只能在行动中使用');
  if (!d.治疗) return toast('这个不能使用');
  if (Raid.world.healing) return toast('正在使用 ' + Raid.world.healing.def.名称);
  if (p.hp >= p.maxhp) return toast('生命值是满的');
  /* 面板里按「使用」：先关面板，再开始读条（读条期间不能开枪） */
  if (Raid.panel) closePanel();
  startHeal(g, it);
  refresh();
}

function sellSelected() {
  const cur = selectedItem();
  if (!cur) return;
  const price = sellPrice(cur.it);
  cur.grid.remove(cur.it);
  Save.data.money += price;
  App.selected = null;
  toast('卖出 ' + itemDef(cur.it.id).名称 + '，获得 ' + money(price));
  refresh();
}

function buyItem(id, price) {
  const d = itemDef(id);
  const need = itemRequireLevel(d);
  if (need > levelNumber()) return toast('等级不足，Lv.' + need + ' 解锁 ' + d.名称);
  if (Save.data.money < price) return toast('资金不足');
  const it = mkItem(id);
  if (!Grids.stash.addAuto(it)) return toast('仓库放不下了，先整理一下');
  Save.data.money -= price;
  toast('买入 ' + itemDef(id).名称);
  refresh();
}

/* 把东西塞出去：背包优先；局内塞不下就丢在地上，避难所里塞不下就拒绝 */
function placeItemOrDrop(it) {
  if (Raid.world) {
    if (Grids.bag.addAuto(it)) return true;
    dropToGround(it);
    return true;
  }
  if (Grids.stash.addAuto(it)) return true;
  if (Grids.bag.addAuto(it)) return true;
  return false;
}

function dropToGround(it) {
  const w = Raid.world;
  if (!w) return false;
  let x = w.player.x + rand(-26, 26);
  let y = w.player.y + rand(-26, 26);
  if (isSolidAt(w, x, y)) { x = w.player.x; y = w.player.y; }
  w.ground.push({ x: x, y: y, it: it, armed: false });
  return true;
}

function dropSelected(g, it) {
  if (!Raid.world) return toast('只能在行动中丢东西');
  g.remove(it);
  dropToGround(it);
  App.selected = null;
  toast('丢下了 ' + itemDef(it.id).名称);
  refresh();
}

/* 把当前弹匣余量和每一发品质写回存档（跨局保留） */
function saveRaidGunMag() {
  const w = Raid.world;
  if (!w || !w.gun || !w.gun.id) return;
  Save.data.mags = Save.data.mags || {};
  Save.data.mags[w.gun.id] = w.mag;
  Save.data.magQ = Save.data.magQ || {};
  Save.data.magQ[w.gun.id] = (w.magQ || []).slice(0, Math.max(0, w.mag));
}

/* 装备变更后同步手上的枪和弹匣 */
function syncRaidGun() {
  const w = Raid.world;
  if (!w) return;
  saveRaidGunMag();
  const id = activeGunId();
  const gd = id ? (Items[id] || {}) : {};
  const mods = id ? gunModsOfEquipped(activeGunSlot()) : [];
  w.gun = gunWithMods(gd, mods);
  w.magCap = w.gun.弹匣容量 || 1;
  w.cal = w.gun.口径 || '';
  w.reloadTime = w.gun.换弹时间 || RELOAD_TIME;
  Save.data.mags = Save.data.mags || {};
  const sm = Save.data.mags[id];
  w.mag = typeof sm === 'number' ? Math.min(sm, w.magCap) : w.magCap;
  const savedQ = (Save.data.magQ && id && Array.isArray(Save.data.magQ[id])) ? Save.data.magQ[id] : [];
  w.magQ = [];
  for (let i = 0; i < w.mag; i++) {
    const q = savedQ[i];
    w.magQ.push(q && BULLET_TYPES[q] ? q : '普通');
  }
  w.reloading = 0;
}

function switchGun(slot) {
  const eq = Save.data.equipped;
  const target = slot || (activeGunSlot() === 'gun' ? 'gun2' : 'gun');
  if (!eq[target]) return toast(target === 'gun' ? '主武器是空的' : '副武器是空的');
  if (target === activeGunSlot()) return toast('已经在用这把了');
  Save.data.activeGun = target;
  syncRaidGun();
  toast('换成 ' + itemDef(eq[target]).名称);
  refresh();
}

function equipItem(g, it) {
  const d = itemDef(it.id);
  const need = itemRequireLevel(d);
  if (need > levelNumber()) return toast('等级不足，Lv.' + need + ' 解锁 ' + d.名称);
  const slots = slotOfItem(d);
  if (!slots) return toast('这个不能装备');
  const eq = Save.data.equipped;

  let slot;
  if (slots.length === 2) {
    if (!eq.gun) slot = 'gun';
    else if (!eq.gun2) slot = 'gun2';
    else slot = activeGunSlot();
  } else {
    slot = slots[0];
  }

  /* 背包 / 弹药袋 / 保险箱：换装要重建格子，里面东西尽量保留 */
  if (d.类别 === '背包' || d.类别 === '弹药袋' || d.类别 === '保险箱') {
    const isBag = d.类别 === '背包';
    const isPouch = d.类别 === '弹药袋';
    const isSafe = d.类别 === '保险箱';
    const cap = d.容量 || (isBag ? BAG_DEFAULT : [2, 2]);
    const src = isBag ? Grids.bag : (isPouch ? Grids.pouch : Grids.safe);
    const keep = [];
    if (src) for (const o of src.items) { if (o !== it) keep.push(cloneItem(o)); }
    const ng = new Grid(cap[0], cap[1]);
    ng.id = isBag ? 'bag' : (isPouch ? 'pouch' : 'safe');
    const overflow = [];
    for (const o of keep) { if (!ng.addAuto(o)) overflow.push(o); }
    if (overflow.length && !Raid.world) return toast('新' + d.类别 + '格子不够，先清一清');
    g.remove(it);
    const prev = eq[slot];
    eq[slot] = it.id;
    if (isBag) Grids.bag = ng; else if (isPouch) Grids.pouch = ng; else Grids.safe = ng;
    for (const o of overflow) dropToGround(o);
    if (prev) {
      if (!placeItemOrDrop(mkItem(prev))) {
        /* 放不下旧装备就撤销这次换装，避免装备凭空消失 */
        eq[slot] = prev;
        if (isBag) Grids.bag = src; else if (isPouch) Grids.pouch = src; else Grids.safe = src;
        g.addAuto(it);
        toast('旧装备没地方放，先清一格');
        refresh();
        return;
      }
    }
    App.selected = null;
    toast('装备 ' + d.名称 + '（' + cap[0] + '×' + cap[1] + '）');
    refresh();
    return;
  }

  const prev = eq[slot];
  const oldMods = (slot === 'gun' || slot === 'gun2') ? gunModsOfEquipped(slot).slice() : [];
  g.remove(it);
  eq[slot] = it.id;
  if (slot === 'gun' || slot === 'gun2') {
    Save.data.gunMods[slot] = gunModsOfItem(it).slice();
  }
  if (prev) {
    const old = mkItem(prev);
    if (slot === 'gun' || slot === 'gun2') old.mods = oldMods;
    if (!placeItemOrDrop(old)) {
      /* 放不下旧装备就撤销这次换装，避免装备凭空消失 */
      eq[slot] = prev;
      if (slot === 'gun' || slot === 'gun2') Save.data.gunMods[slot] = oldMods;
      g.addAuto(it);
      App.selected = null;
      toast('旧装备没地方放，先清一格');
      refresh();
      return;
    }
  }
  if (slot === 'gun' || slot === 'gun2') {
    if (!eq[Save.data.activeGun]) Save.data.activeGun = slot;
    syncRaidGun();
  }
  App.selected = null;
  toast('已装备 ' + d.名称);
  refresh();
}

function unequip(kind) {
  const eq = Save.data.equipped;
  const id = eq[kind];
  if (!id) return;
  const d = itemDef(id);

  if (d.类别 === '背包' || d.类别 === '弹药袋' || d.类别 === '保险箱') {
    const isBag = d.类别 === '背包';
    const isPouch = d.类别 === '弹药袋';
    const isSafe = d.类别 === '保险箱';
    if (isSafe) {
      if (Grids.safe && Grids.safe.items.length) return toast('先把保险箱里的东西拿出来');
    }
    const cap = isBag ? BAG_DEFAULT : [2, 2];
    const src = isBag ? Grids.bag : (isPouch ? Grids.pouch : Grids.safe);
    const keep = src ? src.items.map(cloneItem) : [];
    if (!isSafe) {
      const probe = new Grid(cap[0], cap[1]);
      for (const o of keep) { if (!probe.addAuto(o)) return toast((isBag ? '背包' : '弹药袋') + '里的东西放不下，先清一清'); }
    }
    const boxIt = mkItem(id);
    if (!placeItemOrDrop(boxIt)) return toast('没地方放卸下的装备');
    eq[kind] = null;
    if (isSafe) {
      Grids.safe = null;
    } else {
      const ng = new Grid(cap[0], cap[1]);
      ng.id = isBag ? 'bag' : 'pouch';
      for (const o of keep) ng.addAuto(o);
      if (isBag) Grids.bag = ng; else Grids.pouch = ng;
    }
    toast('已卸下 ' + d.名称);
    refresh();
    return;
  }

  const it = mkItem(id);
  if (kind === 'gun' || kind === 'gun2') it.mods = gunModsOfEquipped(kind).slice();
  if (!placeItemOrDrop(it)) return toast('没地方放卸下的装备');
  eq[kind] = null;
  if (kind === 'gun' || kind === 'gun2') {
    Save.data.gunMods[kind] = [];
    if (Save.data.activeGun === kind) Save.data.activeGun = eq.gun ? 'gun' : (eq.gun2 ? 'gun2' : 'gun');
    syncRaidGun();
  }
  toast('已卸下 ' + d.名称);
  refresh();
}

document.addEventListener('pointerdown', onPointerDown, { passive: false });
document.addEventListener('click', onGridClick);
