/* ===========================================================
   45-mod-ui.js — 武器改装面板
   =========================================================== */

function modTargetGun(target) {
  if (!target) return null;
  if (target.type === 'equipped') {
    const id = Save.data.equipped[target.slot];
    if (!id) return null;
    return { def: Items[id], mods: gunModsOfEquipped(target.slot), slot: target.slot };
  }
  const g = getGrid(target.gridId);
  if (!g) return null;
  const it = g.items.find(o => String(o.uid) === String(target.uid));
  if (!it) return null;
  return { def: Items[it.id], mods: gunModsOfItem(it), item: it, grid: g, gridId: target.gridId };
}

function listAttachmentsFor(gunDef, type) {
  const out = [];
  for (const gid of ['stash', 'bag', 'pouch', 'safe']) {
    const g = getGrid(gid);
    if (!g) continue;
    for (const it of g.items) {
      const d = itemDef(it.id);
      if (d.类别 !== '配件' || d.配件类型 !== type) continue;
      if (!attFits(d, gunDef)) continue;
      out.push({ grid: g, it: it, def: d });
    }
  }
  return out;
}

function applyModChange(target) {
  if (target.type === 'equipped') {
    syncRaidGun();
  }
}

function closeModPanel() {
  const m = $('#modal');
  if (!m) return;
  m.classList.add('hidden');
  m.innerHTML = '';
  App.modTarget = null;
}

function renderModPanel(target) {
  const modal = $('#modal');
  if (!modal) return;
  const info = modTargetGun(target);
  if (!info || !info.def) { closeModPanel(); return; }
  const st = gunWithMods(info.def, info.mods);
  modal.innerHTML = '';
  const box = el('div', 'modal-box');

  const head = el('div', 'modal-head');
  head.innerHTML = `<b>🔧 ${info.def.图标 || ''} ${info.def.名称} · 改装</b>`;
  const x = el('button', 'close-x', '✕');
  x.onclick = closeModPanel;
  head.appendChild(x);
  box.appendChild(head);

  box.appendChild(el('div', 'hintline',
    `伤害 ${st.伤害} · 射速 ${Math.round(st.射速)} · 弹匣 ${st.弹匣容量} · ` +
    `散布 ${(+st.散布).toFixed(3)} · 弹速 ${Math.round(st.弹速)} · ` +
    `后坐力 ${(+st.后坐力).toFixed(1)}`));

  const types = ['瞄具', '枪口', '握把', '弹匣', '枪托', '枪机'];
  for (const type of types) {
    const instId = info.mods.find(id => Items[id] && Items[id].配件类型 === type);
    const row = el('div', 'mod-row');
    row.appendChild(el('div', 'mod-type', type));
    const mid = el('div', 'mod-info');
    if (instId) {
      const a = Items[instId];
      mid.innerHTML = `<b>${a.图标 || ''} ${a.名称}</b>`;
    } else {
      mid.innerHTML = '<span class="dim">空</span>';
    }
    row.appendChild(mid);
    if (instId) {
      const b = el('button', 'btn small', '卸下');
      b.onclick = () => uninstallMod(target, instId);
      row.appendChild(b);
    }
    box.appendChild(row);

    const avail = listAttachmentsFor(info.def, type);
    if (avail.length) {
      const list = el('div', 'mod-avail');
      for (const a of avail) {
        const b = el('button', 'btn small buy', `${a.def.图标 || ''} ${a.def.名称}`);
        b.onclick = () => installMod(target, a);
        list.appendChild(b);
      }
      box.appendChild(list);
    }
  }

  box.appendChild(el('div', 'hintline', '配件从仓库/背包里拿，卸下会放回仓库或背包。'));
  modal.appendChild(box);
}

function openModPanel(target) {
  const modal = $('#modal');
  if (!modal) return;
  if (!modTargetGun(target)) return toast('找不到这把枪');
  App.modTarget = target;
  modal.classList.remove('hidden');
  modal.onclick = e => { if (e.target === modal) closeModPanel(); };
  renderModPanel(target);
}

function installMod(target, entry) {
  const info = modTargetGun(target);
  if (!info) return;
  const type = entry.def.配件类型;
  if (info.mods.some(id => Items[id] && Items[id].配件类型 === type)) {
    return toast('这个位置已经装了配件');
  }
  if (!entry.grid.remove(entry.it)) return;
  info.mods.push(entry.it.id);
  applyModChange(target);
  toast('装上 ' + entry.def.名称);
  refresh();
  renderModPanel(target);
}

function uninstallMod(target, modId) {
  const info = modTargetGun(target);
  if (!info) return;
  const idx = info.mods.indexOf(modId);
  if (idx < 0) return;
  const it = mkItem(modId);
  if (!placeItemOrDrop(it)) return toast('仓库和背包都放不下，先清一格');
  info.mods.splice(idx, 1);
  applyModChange(target);
  toast('卸下 ' + itemDef(modId).名称);
  refresh();
  renderModPanel(target);
}
