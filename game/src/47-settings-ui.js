/* ===========================================================
   47-settings-ui.js — 设置面板（音量 / 特效 / 画质 / 触屏 / 键位）
   =========================================================== */

let keyCaptureAction = null;
let keyCaptureHandler = null;

function keyLabel(k) {
  const names = {
    ' ': '空格', tab: 'Tab', escape: 'Esc', enter: 'Enter', backspace: '退格',
    arrowup: '↑', arrowdown: '↓', arrowleft: '←', arrowright: '→',
    shift: 'Shift', control: 'Ctrl', alt: 'Alt'
  };
  if (!k) return '未设置';
  return names[k] || (k.length === 1 ? k.toUpperCase() : k);
}

function cancelKeyCapture() {
  keyCaptureAction = null;
  if (keyCaptureHandler) {
    window.removeEventListener('keydown', keyCaptureHandler, true);
    keyCaptureHandler = null;
  }
}

function beginKeyCapture(act) {
  cancelKeyCapture();
  keyCaptureAction = act;
  renderSettingsPanel();
  keyCaptureHandler = e => {
    e.preventDefault();
    e.stopPropagation();
    const k = (e.key || '').toLowerCase();
    const target = keyCaptureAction;
    if (!target) return;
    if (k === 'escape' && target !== '关闭') {
      cancelKeyCapture();
      renderSettingsPanel();
      return;
    }
    const keys = Settings().键位;
    for (const a in keys) {
      if (a !== target && keys[a] === k) keys[a] = '';
    }
    keys[target] = k;
    cancelKeyCapture();
    Save.flush();
    renderSettingsPanel();
    toast('「' + target + '」已绑定到 ' + keyLabel(k));
  };
  window.addEventListener('keydown', keyCaptureHandler, true);
}

function settingsRangeRow(label, key, min, max, step, fmt) {
  const gs = Settings();
  const row = el('div', 'set-row');
  row.appendChild(el('div', 'set-lb', label));
  const val = el('span', 'set-val', fmt(gs[key]));
  const inp = document.createElement('input');
  inp.type = 'range';
  inp.min = String(min);
  inp.max = String(max);
  inp.step = String(step);
  inp.value = gs[key];
  inp.className = 'set-range';
  inp.oninput = () => {
    gs[key] = clamp(Math.round(+inp.value), min, max);
    val.textContent = fmt(gs[key]);
    Save.flush();
  };
  row.appendChild(inp);
  row.appendChild(val);
  return row;
}

function renderSettingsPanel() {
  const modal = $('#modal');
  if (!modal) return;
  modal.innerHTML = '';
  const gs = Settings();
  const box = el('div', 'modal-box');

  const head = el('div', 'modal-head');
  head.innerHTML = '<b>⚙️ 设置</b>';
  const x = el('button', 'close-x', '✕');
  x.onclick = closeSettingsPanel;
  head.appendChild(x);
  box.appendChild(head);

  box.appendChild(el('h2', 'sec', '画面与特效'));
  const qrow = el('div', 'set-row');
  qrow.appendChild(el('div', 'set-lb', '画质'));
  const qbtns = el('div', 'seg');
  for (const q of ['高', '中', '低']) {
    const b = el('button', 'segbtn' + (gs.画质 === q ? ' on' : ''), q);
    b.onclick = () => { gs.画质 = q; Save.flush(); renderSettingsPanel(); };
    qbtns.appendChild(b);
  }
  qrow.appendChild(qbtns);
  box.appendChild(qrow);
  box.appendChild(el('div', 'hintline',
    '画质：高 = 原始分辨率 + 完整粒子；中 = 最高 1.5 倍像素比；低 = 1 倍像素比 + 一半粒子（省电稳帧）。'));
  for (const pair of [['粒子', '粒子特效'], ['暗角', '屏幕暗角'], ['小地图', '小地图'], ['震动', '受击震动（手机）']]) {
    const row = el('div', 'set-row');
    row.appendChild(el('div', 'set-lb', pair[1]));
    const t = el('button', 'toggle' + (gs[pair[0]] ? ' on' : ''), gs[pair[0]] ? '开' : '关');
    t.onclick = () => { gs[pair[0]] = !gs[pair[0]]; Save.flush(); renderSettingsPanel(); };
    row.appendChild(t);
    box.appendChild(row);
  }

  box.appendChild(el('h2', 'sec', '声音'));
  box.appendChild(settingsRangeRow('音量', '音量', 0, 100, 5, v => v + '%'));

  box.appendChild(el('h2', 'sec', '触屏操作'));
  box.appendChild(settingsRangeRow('摇杆大小', '摇杆半径', 36, 84, 2, v => v + 'px'));
  box.appendChild(settingsRangeRow('开火死区', '摇杆死区', 8, 48, 2, v => v + 'px'));

  box.appendChild(el('h2', 'sec', '键盘快捷键（电脑端）'));
  box.appendChild(el('div', 'hintline',
    '点按键按钮后直接按新键；同一按键绑定新动作时旧动作会自动解除。Esc 取消（「关闭面板」除外）。'));
  const klist = el('div', 'keylist');
  for (const pair of KEY_ACTION_ORDER) {
    const act = pair[0], label = pair[1];
    const row = el('div', 'keyrow');
    row.appendChild(el('div', 'set-lb', label));
    const capturing = keyCaptureAction === act;
    const b = el('button', 'keybtn' + (capturing ? ' capturing' : ''),
      capturing ? '按一个键…' : keyLabel(gs.键位[act]));
    b.onclick = () => beginKeyCapture(act);
    row.appendChild(b);
    klist.appendChild(row);
  }
  box.appendChild(klist);
  const def = el('button', 'btn small', '恢复默认键位');
  def.onclick = () => {
    cancelKeyCapture();
    gs.键位 = Object.assign({}, DEFAULT_SETTINGS.键位);
    Save.flush();
    renderSettingsPanel();
    toast('键位已恢复默认');
  };
  box.appendChild(el('div', 'savebar')).appendChild(def);

  box.appendChild(el('h2', 'sec', '存档'));
  const reset = el('button', 'btn sell small', '重置存档（清空资金 / 等级 / 联络人 / 仓库 / 战绩）');
  reset.onclick = () => {
    if (!confirm('重置存档会清空资金、等级、联络人好感、仓库和战绩，确定吗？')) return;
    Save.reset();
    initGrids();
    App.selected = null;
    App.mapSel = null;
    closeSettingsPanel();
    renderShelter();
    renderActions();
    toast('存档已重置');
  };
  box.appendChild(reset);
  modal.appendChild(box);
}

function openSettingsPanel() {
  const modal = $('#modal');
  if (!modal) return;
  modal.classList.remove('hidden');
  modal.onclick = e => { if (e.target === modal) closeSettingsPanel(); };
  renderSettingsPanel();
}

function closeSettingsPanel() {
  cancelKeyCapture();
  const modal = $('#modal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.innerHTML = '';
  modal.onclick = null;
}
