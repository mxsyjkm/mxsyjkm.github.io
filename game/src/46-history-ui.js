/* ===========================================================
   46-history-ui.js — 战绩历史页面（避难所 → 历史）
   =========================================================== */

function fmtClock(sec) {
  const s = Math.max(0, Math.round(sec || 0));
  return pad2(Math.floor(s / 60)) + ':' + pad2(s % 60);
}
function fmtDate(ts) {
  const d = new Date(ts);
  if (isNaN(d.getTime())) return '—';
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) +
    ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

function renderHistory(root) {
  const list = Array.isArray(Save.data.history) ? Save.data.history : [];
  const top = el('div', 'topbar');
  top.innerHTML =
    `<div class="tb-left"><div class="money">战绩历史<small>最近 ${list.length} 条 / 最多 30 条</small></div>` +
    `<div class="stats">撤离成功显示带回估值；阵亡 / 超时 / 放弃显示丢失估值</div></div>` +
    `<div class="tb-right"><button class="btn" id="btnback">← 返回</button></div>`;
  root.appendChild(top);

  if (!list.length) {
    root.appendChild(el('div', 'hintline', '还没有行动记录。进图打一局，无论撤离还是阵亡，这里都会留下一条。'));
  }
  const wrap = el('div', 'hist-list');
  for (const h of list) {
    const bad = h.结果 !== '撤离成功';
    const row = el('div', 'hist-row ' + (bad ? 'bad' : 'good'));
    row.innerHTML =
      `<div class="hist-top"><b>${h.地图 || '未知区域'}</b>` +
      `<span class="hist-res ${bad ? 'down' : 'up'}">${h.结果 || '—'}</span></div>` +
      `<div class="hist-sub">${fmtDate(h.时间)} · 用时 ${fmtClock(h.用时)} · 击杀 ${h.击杀 || 0} · ` +
      `${bad ? '丢失' : '带回'} ${money(h.价值 || 0)} · ${h.件数 || 0} 件</div>`;
    wrap.appendChild(row);
  }
  root.appendChild(wrap);

  if (list.length) {
    const clr = el('button', 'btn small sell', '清空历史');
    clr.onclick = () => {
      if (!confirm('清空所有行动历史记录？')) return;
      Save.data.history = [];
      syncAndSave();
      renderShelter();
    };
    root.appendChild(el('div', 'savebar')).appendChild(clr);
  }

  const back = $('#btnback');
  if (back) back.onclick = () => { App.page = 'home'; renderShelter(); renderActions(); };
}
