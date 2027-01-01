/* ===========================================================
   48-progression-ui.js — 联络人 / 等级 / 更新日志界面
   =========================================================== */

function closeInfoPanel() {
  const modal = $('#modal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.innerHTML = '';
  modal.onclick = null;
}

/* ---------------- 更新日志 ---------------- */
function openChangelogPanel() {
  const modal = $('#modal');
  if (!modal) return;
  modal.classList.remove('hidden');
  modal.onclick = e => { if (e.target === modal) closeInfoPanel(); };
  modal.innerHTML = '';
  const box = el('div', 'modal-box');
  const head = el('div', 'modal-head');
  head.innerHTML = `<b>📜 更新日志</b>`;
  const x = el('button', 'close-x', '✕');
  x.onclick = closeInfoPanel;
  head.appendChild(x);
  box.appendChild(head);
  box.appendChild(el('div', 'log-current', `当前版本 <b>v${GAME_VERSION}</b>`));
  const logs = Array.isArray(Changelog.日志) ? Changelog.日志 : [];
  if (!logs.length) {
    box.appendChild(el('div', 'hintline', '还没有更新记录。'));
  }
  for (const log of logs) {
    const item = el('div', 'log-item');
    item.appendChild(el('div', 'log-ver',
      `<b>v${log.版本 || '?'}</b>${log.标题 ? `<span>${log.标题}</span>` : ''}`));
    const list = el('div', 'log-list');
    for (const line of (log.内容 || [])) list.appendChild(el('div', 'log-line', '· ' + line));
    item.appendChild(list);
    box.appendChild(item);
  }
  box.appendChild(el('div', 'hintline', '版本号会显示在避难所顶部和更新日志入口上。'));
  modal.appendChild(box);
}

/* ---------------- 等级 ---------------- */
function openLevelPanel() {
  const modal = $('#modal');
  if (!modal) return;
  modal.classList.remove('hidden');
  modal.onclick = e => { if (e.target === modal) closeInfoPanel(); };
  modal.innerHTML = '';
  const lp = levelProgress();
  const pct = lp.need ? Math.min(100, Math.round(100 * lp.exp / lp.need)) : 100;
  const box = el('div', 'modal-box');
  const head = el('div', 'modal-head');
  head.innerHTML = `<b>⭐ 等级 Lv.${lp.level}</b>`;
  const x = el('button', 'close-x', '✕');
  x.onclick = closeInfoPanel;
  head.appendChild(x);
  box.appendChild(head);

  box.appendChild(el('div', 'level-current',
    `<span>Lv.${lp.level}${lp.level >= lp.max ? '（满级）' : ''}</span>` +
    `<em>${lp.need ? (lp.exp + ' / ' + lp.need + ' 经验') : ('达到满级 Lv.' + lp.max)}</em>`));
  const bar = el('div', 'levelbar');
  bar.innerHTML = `<i style="width:${pct}%"></i>`;
  box.appendChild(bar);
  box.appendChild(el('div', 'hintline',
    `等级上限 Lv.${lp.max}。每局行动结算时获得经验：出勤 +10，击杀每人 +5，成功撤离 +25，带回物资每 ¥400 +1（单局最多 +150）。`));

  box.appendChild(el('h2', 'sec', '等级解锁'));
  const list = el('div', 'lvl-unlocks');
  const entries = levelUnlockEntries();
  for (const u of entries) {
    const on = lp.level >= u.等级;
    const row = el('div', 'lvl-unlock' + (on ? ' on' : ''));
    row.innerHTML =
      `<span class="lv-need">Lv.${u.等级}</span>` +
      `<b>${u.类型}：${u.名称}</b>` +
      `<em>${on ? '已解锁' : '未解锁'}</em>`;
    list.appendChild(row);
  }
  const maxRow = el('div', 'lvl-unlock' + (lp.level >= lp.max ? ' on' : ''));
  maxRow.innerHTML = `<span class="lv-need">Lv.${lp.max}</span><b>满级</b><em>${lp.level >= lp.max ? '已达成' : '未达成'}</em>`;
  list.appendChild(maxRow);
  box.appendChild(list);
  box.appendChild(el('div', 'hintline', '经验来源：出勤、击杀、成功撤离与带回物资价值。'));
  modal.appendChild(box);
}

/* ---------------- 联络人 ---------------- */
function buyContactOffer(contactId, offer) {
  if (!offer || !offer.物品) return;
  const st = contactState(contactId);
  const needFavor = offer.好感 || 0;
  if (st.favor < needFavor) return toast('好感不足，需要好感 ' + needFavor);
  const d = itemDef(offer.物品);
  const needLv = itemRequireLevel(d);
  if (needLv > levelNumber()) return toast('等级不足，Lv.' + needLv + ' 解锁 ' + d.名称);
  return buyItem(offer.物品, offer.价格);
}

function contactFx(contact) {
  return contact.图标 || '👤';
}

function renderContacts(root) {
  const top = el('div', 'topbar');
  top.innerHTML =
    `<div class="tb-left"><div class="money">${money(Save.data.money)}<small>可用资金</small></div>` +
    `<div class="stats">联络人 · 做任务涨好感 · 完美弹只在联络人处出售</div></div>` +
    `<div class="tb-right"><button class="btn" id="btnback">← 返回</button></div>`;
  root.appendChild(top);
  root.appendChild(el('div', 'hintline',
    '每完成一个联络人任务，点「领取好感」涨好感并拿赏金。好感达到商品要求后，才能买对应的完美弹。'));

  if (!ContactDefs.length) {
    root.appendChild(el('div', 'hintline', '没有联络人数据（data/contacts.json）。'));
  }
  for (const c of ContactDefs) {
    const st = contactState(c.id);
    const maxFavor = contactMaxFavor(c.id);
    const card = el('div', 'contact-card');
    const head = el('div', 'contact-head');
    head.innerHTML =
      `<div class="contact-ic">${contactFx(c)}</div>` +
      `<div class="contact-main"><div class="contact-nm">${c.名称}` +
      `<span>${c.称号 || '联络人'}</span></div>` +
      `<div class="contact-desc">${c.介绍 || ''}</div></div>` +
      `<div class="contact-favor">♥ ${st.favor}/${maxFavor}</div>`;
    card.appendChild(head);

    card.appendChild(el('div', 'contact-sub', '委托任务'));
    for (const task of (c.任务 || [])) {
      const ts = st.tasks[task.id];
      const target = task.目标 || 1;
      const valueType = task.类型 === '带出价值';
      const prog = valueType
        ? (money(ts.progress || 0) + ' / ' + money(target))
        : ((ts.progress || 0) + ' / ' + target);
      const row = el('div', 'task-row' + (ts.claimed ? ' done' : (ts.done ? ' ready' : '')));
      row.innerHTML =
        `<div class="task-main"><b>${task.名称}</b><span>${task.类型} · ${prog}` +
        ` · +${task.好感 || 0} 好感${task.奖励 ? ' · 赏金 ' + money(task.奖励) : ''}</span></div>`;
      if (ts.claimed) {
        row.appendChild(el('span', 'task-state done', '已领取'));
      } else if (ts.done) {
        const b = el('button', 'btn primary small', '领取好感');
        b.onclick = () => {
          const ok = claimContactTask(c.id, task.id);
          if (ok) {
            toast('领取「' + task.名称 + '」，好感 +' + (task.好感 || 0) +
              (task.奖励 ? '，赏金 ' + money(task.奖励) : ''));
            refresh();
          }
        };
        row.appendChild(b);
      } else {
        row.appendChild(el('span', 'task-state', '进行中'));
      }
      card.appendChild(row);
    }

    card.appendChild(el('div', 'contact-sub', '专属商品'));
    for (const offer of (c.商品 || [])) {
      const d = Items[offer.物品];
      if (!d) continue;
      const needFavor = offer.好感 || 0;
      const favorOk = st.favor >= needFavor;
      const needLv = itemRequireLevel(d);
      const lvOk = levelNumber() >= needLv;
      const canBuy = favorOk && lvOk;
      const row = el('div', 'contact-offer' + (canBuy ? '' : ' locked'));
      const meta = `${d.口径 || d.类别 || ''} · ${d.数量 ? d.数量 + '发' : (d.品质 || '')}` +
        ` · 需要好感 ${needFavor}` + (needLv > 1 ? ` · Lv.${needLv} 解锁` : '');
      row.innerHTML =
        `<div class="mk-ic">${d.图标 || '📦'}</div>` +
        `<div class="mk-nm">${d.名称}<span>${meta}</span></div>` +
        `<div class="mk-pr">${money(offer.价格)}</div>`;
      const b = el('button', 'btn buy small' +
        (!canBuy || Save.data.money < offer.价格 ? ' off' : ''),
        !favorOk ? ('需好感 ' + needFavor) : (!lvOk ? ('Lv.' + needLv + ' 解锁') : '购买'));
      b.disabled = !canBuy;
      b.onclick = () => buyContactOffer(c.id, offer);
      row.appendChild(b);
      card.appendChild(row);
    }
    root.appendChild(card);
  }

  const back = $('#btnback');
  if (back) back.onclick = () => {
    App.page = 'home';
    App.selected = null;
    renderShelter();
    renderActions();
  };
}
