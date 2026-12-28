/* ===========================================================
   50-main.js — 启动 / 存档同步 / 全局刷新
   =========================================================== */

function initGrids() {
  Grids.stash = new Grid(10, 12);
  Grids.stash.id = 'stash';
  const cap = bagCapacity();
  Grids.bag = new Grid(cap[0], cap[1]);
  Grids.bag.id = 'bag';
  const pcap = pouchCapacity();
  Grids.pouch = pcap ? new Grid(pcap[0], pcap[1]) : null;
  if (Grids.pouch) Grids.pouch.id = 'pouch';
  deserInto(Grids.stash, Save.data.stash);
  deserInto(Grids.bag, Save.data.bag);
  if (Grids.pouch) deserInto(Grids.pouch, Save.data.pouch);
}

function syncAndSave() {
  if (!Save.data) return;
  Save.data.stash = serGrid(Grids.stash);
  Save.data.bag = serGrid(Grids.bag);
  Save.data.pouch = Grids.pouch ? serGrid(Grids.pouch) : [];
  Save.flush();
}

/* 任何改动之后调用：重画当前界面 + 存盘 */
function refresh() {
  if (Raid.world) {
    if (Raid.panel) renderPanel();
  } else {
    renderShelter();
  }
  renderActions();
  syncAndSave();
}

window.addEventListener('error', e => {
  try { toast('脚本错误：' + (e.message || e.type)); } catch (x) {}
  console.error(e.error || e.message);
});

function boot() {
  Save.load();
  initGrids();
  renderShelter();
  renderActions();
  syncAndSave();
}

boot();
