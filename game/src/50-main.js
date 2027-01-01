/* ===========================================================
   50-main.js — 启动 / 存档同步 / 全局刷新
   =========================================================== */

function initGrids() {
  const sd = stashDims();
  Grids.stash = new Grid(sd[0], sd[1]);
  Grids.stash.id = 'stash';
  const cap = bagCapacity();
  Grids.bag = new Grid(cap[0], cap[1]);
  Grids.bag.id = 'bag';
  const pcap = pouchCapacity();
  Grids.pouch = pcap ? new Grid(pcap[0], pcap[1]) : null;
  if (Grids.pouch) Grids.pouch.id = 'pouch';
  const scap = safeCapacity();
  Grids.safe = scap ? new Grid(scap[0], scap[1]) : null;
  if (Grids.safe) Grids.safe.id = 'safe';
  deserInto(Grids.stash, Save.data.stash);
  deserInto(Grids.bag, Save.data.bag);
  if (Grids.pouch) deserInto(Grids.pouch, Save.data.pouch);
  if (Grids.safe) deserInto(Grids.safe, Save.data.safe);
}

function syncAndSave() {
  if (!Save.data) return;
  Save.data.stash = serGrid(Grids.stash);
  Save.data.bag = serGrid(Grids.bag);
  Save.data.pouch = Grids.pouch ? serGrid(Grids.pouch) : [];
  Save.data.safe = Grids.safe ? serGrid(Grids.safe) : [];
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
  setupInventoryKeys();
  preloadTextures();
  renderShelter();
  renderActions();
  syncAndSave();
  /* 第一次触摸屏幕后再预热枪声音频，避免开局第一枪解码延迟 */
  const warm = () => { try { Sfx.preloadAll(); } catch (e) {} };
  window.addEventListener('pointerdown', warm, { once: true });
  window.addEventListener('keydown', warm, { once: true });
}

boot();
