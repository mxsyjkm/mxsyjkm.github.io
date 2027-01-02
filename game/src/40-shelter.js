/* ===========================================================
   40-shelter.js — 避难所：装备 / 出勤 / 仓库 / 背包 / 黑市
   =========================================================== */

function equipSlot(slot) {
  const id = Save.data.equipped[slot.key];
  const d = id ? Items[id] : null;
  const isGun = slot.key === 'gun' || slot.key === 'gun2';
  const on = isGun && activeGunSlot() === slot.key && d;
  const box = el('div', 'slot' + (d ? '' : ' empty') + (on ? ' active' : ''));
  let extra = '';
  if (d) {
    if (isGun) {
      const st = gunWithMods(d, gunModsOfEquipped(slot.key));
      const m = Save.data.mags[id];
      const mods = gunModsOfEquipped(slot.key);
      extra = '弹匣 ' + (typeof m === 'number' ? Math.min(m, st.弹匣容量) : st.弹匣容量) + '/' + st.弹匣容量 +
        ' · ' + st.口径 + (mods.length ? ' · 配件' + mods.length : '');
    }
    if (slot.key === 'armor' || slot.key === 'helmet') {
      extra = '减伤 ' + Math.round((d.减伤 || 0) * 100) + '%' + (d.夜视 ? ' · 夜视' : '');
    }
    if (slot.key === 'bag') extra = '容量 ' + (d.容量 || []).join('×');
    if (slot.key === 'pouch') extra = '容量 ' + (d.容量 || []).join('×');
    if (slot.key === 'safe') extra = '容量 ' + (d.容量 || []).join('×') + ' · 阵亡不掉';
  }
  const tex = d ? itemTexture(d) : null;
  box.innerHTML = `<div class="slot-lb">${slot.label}</div>` +
    (tex ? `<img class="slot-tex" src="${tex}" alt="">` : `<div class="slot-ic">${d ? d.图标 : '—'}</div>`) +
    `<div class="slot-nm">${d ? d.名称 : '未装备'}</div>` +
    (extra ? `<div class="slot-lb slot-sub">${extra}</div>` : '');
  if (d) box.onclick = () => unequip(slot.key);
  return box;
}

function upgradeStash() {
  const lv = stashLevel();
  const next = STASH_LEVELS[lv + 1];
  if (!next) return toast('仓库已经扩建到最大');
  if (Save.data.money < next.cost) return toast('资金不足，需要 ' + money(next.cost));
  const ng = new Grid(next.w, next.h);
  ng.id = 'stash';
  for (const it of Grids.stash.items) ng.addAuto(it);
  Grids.stash = ng;
  Save.data.stashLevel = lv + 1;
  Save.data.money -= next.cost;
  toast(`仓库扩建到 ${next.w}×${next.h}`);
  refresh();
}

/* 地图缩略图：一格一像素，直接放大看 */
function mapPreview(def) {
  let c;
  try { c = document.createElement('canvas'); } catch (e) { return el('div', 'hintline', '（画布不支持）'); }
  const W = def.尺寸[0], H = def.尺寸[1];
  c.width = W; c.height = H;
  c.className = 'mapprev';
  /* 保持比例：把高度限制在 190px 以内 */
  c.style.maxWidth = Math.round(190 * W / H) + 'px';
  const g = c.getContext ? c.getContext('2d') : null;
  if (!g) return c;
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
  g.fillStyle = '#3a4250';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#0c0f14';
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) if (solid[y * W + x]) g.fillRect(x, y, 1, 1);
  }
  for (const c2 of (def.箱子 || [])) {
    g.fillStyle = '#c9b489';
    g.fillRect(c2.x, c2.y, 1, 1);
  }
  for (const lk of (def.锁门 || [])) {
    const r = lk.门;
    if (!r) continue;
    g.fillStyle = '#d49a3a';
    g.fillRect(r.x, r.y, r.w, r.h);
  }
  if (def.撤离) { g.fillStyle = '#7ee2a8'; g.fillRect(def.撤离.x - 1, def.撤离.y - 1, 3, 3); }
  if (def.出生) { g.fillStyle = '#ffffff'; g.fillRect(def.出生.x, def.出生.y, 2, 2); }
  return c;
}

function renderShelter() {
  const root = $('#shelter');
  if (!root) return;
  root.innerHTML = '';
  if (App.page === 'market') { renderMarket(root); return; }
  if (App.page === 'history') { renderHistory(root); return; }
  if (App.page === 'contacts') { renderContacts(root); return; }

  const s = Save.data.stats;
  const lvInfo = levelProgress();
  const lvPct = lvInfo.need ? Math.round(100 * lvInfo.exp / lvInfo.need) : 100;
  const lvText = lvInfo.need ? (lvInfo.exp + '/' + lvInfo.need) : '满级';
  const top = el('div', 'topbar');
  top.innerHTML =
    `<div class="tb-left">` +
    `<div class="money">${money(Save.data.money)}<small>可用资金</small></div>` +
    `<div class="stats">撤离 ${s.extracts} · 阵亡 ${s.deaths} · 击杀 ${s.kills} · 出勤 ${s.raids} · v${GAME_VERSION}</div>` +
    `<button class="lvlchip" id="btnlevel" title="查看等级与解锁">` +
    `<span>Lv.${lvInfo.level}</span><i class="lvlbar"><b style="width:${lvPct}%"></b></i><em>${lvText}</em>` +
    `</button>` +
    `</div>` +
    `<div class="tb-right">` +
    `<button class="btn" id="btncontacts">联络人</button>` +
    `<button class="btn buy" id="btnmarket">黑市</button>` +
    `<button class="btn" id="btnhistory">历史</button>` +
    `<button class="btn" id="btnsettings">设置</button>` +
    `</div>`;
  root.appendChild(top);

  const logbanner = el('button', 'logbanner',
    `<b>📜 v${GAME_VERSION} 更新日志</b><span>头盔 · 夜战 · 弹匣品质 → 点这里看改了什么</span>`);
  logbanner.onclick = () => openChangelogPanel();
  root.appendChild(logbanner);

  /* 存档导入 / 导出 */
  const savebar = el('div', 'savebar');
  const bExp = el('button', 'btn', '导出存档');
  bExp.onclick = () => { SaveTransfer.exportSave(); };
  const bImp = el('button', 'btn', '导入存档');
  bImp.onclick = () => { SaveTransfer.pickImportFile(); };
  savebar.appendChild(bExp);
  savebar.appendChild(bImp);
  root.appendChild(savebar);

  root.appendChild(el('h2', 'sec', '装备（点一下卸下）'));
  const slots = el('div', 'slots');
  for (const sl of EQUIP_SLOTS) slots.appendChild(equipSlot(sl));
  root.appendChild(slots);

  /* 已装备武器的改装入口 */
  const modbar = el('div', 'modbar');
  for (const gs of [{ key: 'gun', label: '主武器' }, { key: 'gun2', label: '副武器' }]) {
    const id = Save.data.equipped[gs.key];
    if (!id) continue;
    const d = Items[id];
    const b = el('button', 'btn small', `🔧 改装${gs.label}（${d.名称}）`);
    b.onclick = () => openModPanel({ type: 'equipped', slot: gs.key });
    modbar.appendChild(b);
  }
  if (modbar.children.length) root.appendChild(modbar);

  root.appendChild(el('h2', 'sec', '出勤'));
  const maps = el('div', 'maps');
  const mapIds = Object.keys(Maps);
  if (!mapIds.length) maps.appendChild(el('div', 'hintline', '还没有地图数据，去 data/maps/ 里加一个。'));
  for (const id of mapIds) {
    const m = Maps[id];
    const needLv = mapRequireLevel(m);
    const locked = levelNumber() < needLv;
    /* 随机地图：卡片里给一张示例布局，真正开始时会重新生成 */
    const mv = locked ? m : (m.随机生成 ? genRandomMapDef(m) : m);
    const expanded = !locked && App.mapSel === id;
    const card = el('div', 'mapcard' + (expanded ? ' open' : '') + (locked ? ' locked' : ''));
    const head = el('button', 'mapbtn');
    head.innerHTML =
      `<div class="mp-ic">${locked ? '🔒' : (m.夜间 ? '🌙' : (m.随机生成 ? '🎲' : (m.尺寸[0] > 80 ? '🗺️' : '🧭')))}</div>` +
      `<div class="mp-main"><div class="mn">${m.名称}</div>` +
      `<div class="md">${m.难度 || ''}${m.夜间 ? ' · 夜战' : ''} · ${m.提示 || ''}` +
      (locked ? ` · <span class="locktx">Lv.${needLv} 解锁</span>` : '') + `</div></div>` +
      `<div class="go${locked ? ' locked' : ''}">${locked ? 'Lv.' + needLv + ' 解锁' : (expanded ? '收起' : '详情 ▸')}</div>`;
    head.onclick = () => {
      if (locked) return toast('等级不足，Lv.' + needLv + ' 解锁 ' + m.名称);
      App.mapSel = expanded ? null : id;
      App.selected = null;
      renderShelter();
    };
    card.appendChild(head);

    if (expanded) {
      const detail = el('div', 'mapdetail');
      const pv = mapPreview(mv);
      detail.appendChild(pv);
      if (m.随机生成) detail.appendChild(el('div', 'hintline', '↑ 示例布局：每局开始时会重新生成房间、箱子、敌人和撤离点。'));
      const enemies = (mv.敌人 || []).reduce((a, e) => a + (e.数量 || 0), 0);
      const kinds = (mv.敌人 || []).map(e => (Enemies[e.类型] ? Enemies[e.类型].名称 : e.类型) + '×' + e.数量).join('、');
      const exN = (mv.撤离点 && mv.撤离点.length) ? mv.撤离点.length : (mv.撤离 ? 1 : 0);
      detail.appendChild(el('div', 'hintline',
        `地图 ${mv.尺寸[0]}×${mv.尺寸[1]} 格 · ${Math.round((mv.时长 || 0) / 60)} 分钟 · ` +
        `${(mv.箱子 || []).length} 个箱子 · 敌人 ${enemies} 个（${kinds}） · ` +
        `撤离点 ${exN} 个（每局随机启用一个）` +
        (mv.夜间 ? ' · 夜战：小地图关闭，需装备夜视仪才能看清' : '')));
      const start = el('button', 'btn primary big', '▶ 开始游戏');
      start.onclick = () => startRaid(id);
      detail.appendChild(start);
      card.appendChild(detail);
    }
    maps.appendChild(card);
  }
  root.appendChild(maps);

  root.appendChild(el('h2', 'sec', '仓库'));
  const lv = stashLevel();
  root.appendChild(gridPanel(Grids.stash, 'stash',
    `仓库 Lv.${lv + 1}（${Grids.stash.w}×${Grids.stash.h}，撤离回来的东西先放这）`, 30));
  const nextStash = STASH_LEVELS[lv + 1];
  const upRow = el('div', 'stash-up');
  if (nextStash) {
    const up = el('button', 'btn buy small',
      `扩建仓库 → ${nextStash.w}×${nextStash.h}（${money(nextStash.cost)}）`);
    up.onclick = () => upgradeStash();
    upRow.appendChild(up);
  } else {
    upRow.appendChild(el('div', 'hintline', '仓库已经扩建到最大。'));
  }
  root.appendChild(upRow);

  root.appendChild(el('h2', 'sec', '背包'));
  root.appendChild(gridPanel(Grids.bag, 'bag', '背包（出发时带的就是这些）', 34));
  if (Grids.pouch) {
    root.appendChild(el('h2', 'sec', '弹药袋'));
    root.appendChild(gridPanel(Grids.pouch, 'pouch', '弹药袋（换弹先从这里拿）', 34));
  } else {
    root.appendChild(el('div', 'hintline', '没有装备弹药袋：换弹会直接用背包里的子弹，容易打着打着没子弹。'));
  }
  if (Grids.safe) {
    root.appendChild(el('h2', 'sec', '保险箱'));
    root.appendChild(gridPanel(Grids.safe, 'safe', '保险箱（阵亡时里面的东西不掉）', 34));
  } else {
    root.appendChild(el('div', 'hintline', '没有装备保险箱：可以在黑市买一个，阵亡时保住里面的东西。'));
  }

  root.appendChild(el('div', 'hintline',
    '点仓库或背包里的物品 → 底部出现操作按钮（装备 / 卖出 / 移动）。<br>' +
    '选中物品后点目标格子也可以直接移动。<br>' +
    '加内容：往 data/ 里丢新的 json，再跑一次 node build.js。'));

  const ct = $('#btncontacts');
  if (ct) ct.onclick = () => { App.page = 'contacts'; App.selected = null; renderShelter(); renderActions(); };
  const lvb = $('#btnlevel');
  if (lvb) lvb.onclick = () => openLevelPanel();
  const mk = $('#btnmarket');
  if (mk) mk.onclick = () => { App.page = 'market'; App.selected = null; renderShelter(); renderActions(); };
  const hb = $('#btnhistory');
  if (hb) hb.onclick = () => { App.page = 'history'; App.selected = null; renderShelter(); renderActions(); };
  const sb = $('#btnsettings');
  if (sb) sb.onclick = () => openSettingsPanel();
}

function renderMarket(root) {
  const top = el('div', 'topbar');
  top.innerHTML =
    `<div class="tb-left"><div class="money">${money(Save.data.money)}<small>可用资金</small></div>` +
    `<div class="stats">黑市 · 卖出回收 ${Math.round((Market.回收系数 || 0.62) * 100)}%` +
    `（武器 ${Math.round(categorySellRate('武器') * 100)}%）</div></div>` +
    `<div class="tb-right"><button class="btn" id="btnback">← 返回</button></div>`;
  root.appendChild(top);

  /* 按类别分栏 */
  const order = ['武器', '弹药', '道具', '配件', '护甲', '头盔', '背包', '弹药袋', '保险箱', '医疗', '钥匙', '变卖物', '其他'];
  const offers = Market.出售 || [];
  const cats = [];
  for (const o of offers) {
    const d = Items[o.物品];
    if (!d) continue;
    const c = d.类别 || '其他';
    if (cats.indexOf(c) < 0) cats.push(c);
  }
  cats.sort((a, b) => {
    const ia = order.indexOf(a), ib = order.indexOf(b);
    return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
  });
  if (!App.marketTab || cats.indexOf(App.marketTab) < 0) App.marketTab = cats[0] || '武器';

  const tabs = el('div', 'mktabs');
  for (const c of cats) {
    const b = el('button', 'mktab' + (c === App.marketTab ? ' on' : ''), c);
    b.onclick = () => { App.marketTab = c; renderShelter(); };
    tabs.appendChild(b);
  }
  root.appendChild(tabs);

  root.appendChild(el('h2', 'sec', `买入 · ${App.marketTab}`));
  const list = el('div');
  const shown = offers.filter(o => {
    const d = Items[o.物品];
    return d && (d.类别 || '其他') === App.marketTab;
  }).sort((a, b) => a.价格 - b.价格);
  for (const o of shown) {
    const d = Items[o.物品];
    const tex = itemTexture(d);
    const needLv = itemRequireLevel(d);
    const locked = needLv > levelNumber();
    const row = el('div', 'mk-row' + (locked ? ' locked' : ''));
    row.innerHTML =
      `<div class="mk-ic">${tex ? `<img class="mk-tex" src="${tex}" alt="">` : (d.图标 || '📦')}</div>` +
      `<div class="mk-nm">${d.名称}<span>${d.类别} · ${d.尺寸[0]}×${d.尺寸[1]} · 回收 ${money(sellPrice(mkItem(o.物品)))}` +
      (locked ? ` · Lv.${needLv} 解锁` : '') + `</span></div>` +
      `<div class="mk-pr">${money(o.价格)}</div>`;
    const btn = el('button', 'btn buy ' + (Save.data.money < o.价格 ? 'off' : '') + (locked ? ' off' : ''),
      locked ? 'Lv.' + needLv + ' 解锁' : '买入');
    btn.disabled = locked;
    btn.onclick = () => buyItem(o.物品, o.价格);
    row.appendChild(btn);
    list.appendChild(row);
  }
  if (!shown.length) list.appendChild(el('div', 'hintline', '这个分类暂时没有货。'));
  root.appendChild(list);
  root.appendChild(el('div', 'hintline',
    '卖出请回主界面：点仓库或背包里的物品，底部有「卖出」。完美弹只在「联络人」页出售。'));

  const back = $('#btnback');
  if (back) back.onclick = () => { App.page = 'home'; App.selected = null; renderShelter(); renderActions(); };
}
