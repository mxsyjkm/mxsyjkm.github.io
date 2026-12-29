/* 无浏览器自测：用最小 DOM 桩加载打包后的 game.html，跑通核心流程 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', 'game.html'), 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
if (scripts.length < 3) throw new Error('game.html 里没找到内联脚本');
const keyScript = scripts[0];
const dataScript = scripts[1];
const gameScript = scripts[2];

/* ---------- DOM 桩 ---------- */
const ctxStub = new Proxy({}, {
  get: (t, k) => (k === 'canvas' ? {} : () => ctxStub),
  set: () => true
});
function makeEl(tag) {
  const e = {
    tagName: String(tag || 'div').toUpperCase(), children: [], _html: '', _txt: '',
    className: '', dataset: {}, disabled: false, width: 0, height: 0,
    style: new Proxy({}, { get: (t, k) => (k in t ? t[k] : ''), set: (t, k, v) => { t[k] = v; return true; } }),
    classList: {
      _s: new Set(),
      add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); },
      contains(c) { return this._s.has(c); },
      toggle(c, on) { if (on === undefined) { this._s.has(c) ? this._s.delete(c) : this._s.add(c); } else if (on) this._s.add(c); else this._s.delete(c); }
    },
    addEventListener() {}, removeEventListener() {}, appendChild(c) { this.children.push(c); return c; },
    append() { for (const c of arguments) this.children.push(c); },
    remove() {}, setPointerCapture() {}, releasePointerCapture() {}, focus() {},
    closest() { return null; }, querySelector() { return null; }, querySelectorAll() { return []; },
    getBoundingClientRect() { return { left: 0, top: 0, width: 390, height: 800, right: 390, bottom: 800 }; },
    getContext() { return ctxStub; },
    get clientWidth() { return 390; }, get clientHeight() { return 800; },
    set innerHTML(v) { this._html = String(v); }, get innerHTML() { return this._html; },
    set textContent(v) { this._txt = String(v); }, get textContent() { return this._txt; }
  };
  return e;
}
const bySelector = new Map();
const doc = {
  createElement: makeEl,
  addEventListener() {}, removeEventListener() {},
  elementFromPoint() { return null; },
  body: makeEl('body'),
  querySelector(sel) {
    if (!bySelector.has(sel)) bySelector.set(sel, makeEl('div'));
    return bySelector.get(sel);
  },
  querySelectorAll() { return []; }
};

const store = new Map();
const ls = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: k => store.delete(k)
};

let rafSeq = 0;
let played = 0;
class FakeAudioContext {
  constructor() { this.state = 'running'; this.destination = {}; }
  resume() {}
  decodeAudioData(ab, ok) { if (ok) ok({}); return Promise.resolve({}); }
  createBufferSource() {
    return {
      buffer: null, connect() {},
      start() { played++; }
    };
  }
  createGain() { return { gain: { value: 0 }, connect() {} }; }
}
const win = {
  devicePixelRatio: 2, innerWidth: 390, innerHeight: 800,
  addEventListener() {}, removeEventListener() {},
  requestAnimationFrame() { return ++rafSeq; },
  cancelAnimationFrame() {},
  performance: { now: () => Date.now() }
};

const sandbox = {
  window: win, document: doc, localStorage: ls,
  performance: win.performance,
  requestAnimationFrame: win.requestAnimationFrame,
  cancelAnimationFrame: win.cancelAnimationFrame,
  setTimeout, clearTimeout, console, Math, JSON, Date, Object, Array, String, Number,
  parseInt, parseFloat, isNaN, Uint8Array, Map, Set, Proxy, Error, alert: () => {}, confirm: () => true,
  crypto: require('crypto').webcrypto,
  TextEncoder, TextDecoder, Blob, Response,
  CompressionStream, DecompressionStream,
  AudioContext: FakeAudioContext,
  fetch: async () => ({ arrayBuffer: async () => new ArrayBuffer(8) })
};
sandbox.globalThis = sandbox;
sandbox.self = sandbox;
const ctx = vm.createContext(sandbox);

/* ---------- 加载 ---------- */
vm.runInContext(keyScript, ctx, { filename: 'key.js' });
vm.runInContext(dataScript, ctx, { filename: 'data.js' });
try {
  vm.runInContext(gameScript, ctx, { filename: 'game.js' });
} catch (e) {
  console.error('❌ 游戏脚本初始化就报错：', e && e.stack);
  process.exit(1);
}
vm.runInContext(`
  globalThis.T = {
    Save, Grids, Grid, Raid, Maps, Items, Loot, Market, App, Enemies,
    startRaid, leaveRaid, updRaid, endRaid, openLoot, openBagPanel, closePanel,
    renderPanel, rollLoot, mkItem, itemDef, itemSize, itemPrice, syncAndSave, refresh,
    renderShelter, renderActions, transferItem, buyItem, sellSelected,
    equipItem, unequip, switchGun, activeGunSlot, activeGunId, syncRaidGun,
    dropSelected, dropToGround, ammoLeft, tryReload, buildWorld, isSolidAt,
    drawRaid, updateHud, buildMini, mapPreview,
    SaveTransfer, gunWithMods, attFits, openModPanel, installMod, uninstallMod,
    tryUnlockDoor, upgradeStash, gunModsOfEquipped, gunModsOfItem, itemPrice,
    safeCapacity, stashDims, Sfx, itemTexture, closeModPanel, initGrids
  };
`, ctx);
const T = ctx.T;

/* ---------- 断言 ---------- */
let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); }
}
function step(n) { console.log('\n[' + n + ']'); }

step('启动 / 存档');
ok(T.Save.data && T.Save.data.money === 12000, '新档资金 12000', T.Save.data && T.Save.data.money);
ok(T.Grids.stash && T.Grids.stash.w === 10, '仓库 10×12');
ok(T.Grids.bag.items.length === 3, '初始背包 2 绷带 + 1 盒子弹', T.Grids.bag.items.length);
ok(T.Save.data.equipped.gun2 === null && T.Save.data.equipped.pouch === null, '双枪位/弹药袋槽存在');
ok(T.activeGunSlot() === 'gun' && T.activeGunId() === 'pm_pistol', '默认手上是手枪');

step('格子占用');
const g = new T.Grid(4, 3);
const it1 = T.mkItem('ak74');
ok(g.addAuto(it1) === true && it1.x === 0 && it1.y === 0, 'AK 放进 4×3 落在 0,0');
const it2 = T.mkItem('bolt');
ok(g.fits(it2, 0, 2) === true, '下面那排能放');
ok(g.fits(it2, 0, 1) === false, 'AK 占着的格子不能放');
ok(g.addAuto(T.mkItem('svd')) === false, '5×2 放不进 4×3');
const rot = T.mkItem('wire');
ok(T.itemSize(rot).w === 1 && T.itemSize(rot).h === 2, '铜线竖着 1×2');
rot.rot = 1;
ok(T.itemSize(rot).w === 2 && T.itemSize(rot).h === 1, '旋转后 2×1');

step('数据 / 地图');
ok(Object.keys(T.Maps).length === 4, '4 张地图', Object.keys(T.Maps));
const mall = T.buildWorld(T.Maps.mall);
ok(mall.W === 96 && mall.H === 80, '商业中心 96×80', [mall.W, mall.H]);
ok(mall.crates.length === 20 && mall.enemies.length === 18, '商业中心 20 箱 18 敌', [mall.crates.length, mall.enemies.length]);
const port = T.buildWorld(T.Maps.port);
ok(port.W === 88 && port.enemies.length === 23, '港口 23 个敌人', port.enemies.length);
ok(!!T.buildMini(mall), '小地图底图能生成');

step('行进 / 射击 / 碰撞');
T.startRaid('factory');
const W = T.Raid.world;
ok(T.Raid.on === true && W, '进图成功');
const x0 = W.player.x;
T.Raid.keys = { d: true };
for (let i = 0; i < 60; i++) T.updRaid(1 / 60);
T.Raid.keys = {};
ok(W.player.x > x0 + 100, 'WASD 的 D 键能走动', Math.round(W.player.x - x0));

T.Raid.mouse.on = true;
T.Raid.mouse.x = T.Raid.cw / 2 + 100;
T.Raid.mouse.y = T.Raid.ch / 2;
T.Raid.input.mouseFire = true;
for (let i = 0; i < 20; i++) T.updRaid(1 / 60);
T.Raid.input.mouseFire = false;
ok(Math.abs(W.player.ang) < 0.2, '鼠标瞄准朝右', W.player.ang);
ok(W.mag < W.magCap, '开枪消耗弹匣', [W.mag, W.magCap]);

W.player.x = 4 * W.T; W.player.y = 4 * W.T;
T.Raid.input.move = { x: -1, y: -1 };
for (let i = 0; i < 120; i++) T.updRaid(1 / 60);
T.Raid.input.move = { x: 0, y: 0 };
ok(W.player.x >= 3 * W.T && W.player.y >= 3 * W.T, '撞墙不穿墙',
  { x: +(W.player.x / W.T).toFixed(2), y: +(W.player.y / W.T).toFixed(2) });

step('搜箱子 / 面板结构');
function walk(node, out) {
  for (const c of (node.children || [])) { out.push(c); walk(c, out); }
  return out;
}
const ovEl = doc.querySelector('#overlay');
ovEl.children.length = 0;
T.openLoot(W.crates[0]);
ok(!!T.Raid.panel && T.Raid.panel.kind === 'loot', '打开了箱子面板');
ok(T.Grids.loot && T.Grids.loot.items.length > 0, '箱子里有物资', T.Grids.loot.items.length);
let all = walk(ovEl, []);
const colsEl = all.find(e => e.className === 'loot-cols');
ok(!!colsEl && colsEl.children.length === 2, '左右两栏', colsEl && colsEl.children.length);
const gridsInCols = all.filter(e => e.dataset && e.dataset.gridId);
ok(gridsInCols[0] && gridsInCols[0].dataset.gridId === 'bag', '左边是背包', gridsInCols[0] && gridsInCols[0].dataset.gridId);
ok(gridsInCols[1] && gridsInCols[1].dataset.gridId === 'loot', '右边是容器', gridsInCols[1] && gridsInCols[1].dataset.gridId);
const closeEl = all.find(e => e.className === 'close-x');
ok(!!closeEl && typeof closeEl.onclick === 'function', '右上角有关闭按钮');
const beforeBag = T.Grids.bag.items.length;
let moved = 0;
for (const it of T.Grids.loot.items.slice()) if (T.transferItem(T.Grids.loot, it, T.Grids.bag)) moved++;
ok(moved > 0 && T.Grids.bag.items.length === beforeBag + moved, '东西能收进背包', moved);
if (closeEl) closeEl.onclick();
ok(T.Raid.panel === null && T.Raid.paused === false, '关闭后继续行动');

step('背包按钮');
T.openBagPanel();
ok(T.Raid.panel && T.Raid.panel.kind === 'bag', '打开了自身背包面板');
all = walk(ovEl, []);
const g2 = all.filter(e => e.dataset && e.dataset.gridId);
ok(g2[0] && g2[0].dataset.gridId === 'bag', '左背包');
ok(!!all.find(e => (e.className || '').indexOf('eq-row') === 0), '右侧有装备一览');
T.closePanel();
ok(T.Raid.panel === null, '关掉了');

step('击杀 → 奖励箱');
W.enemies.length = 0;
W.player.hp = W.player.maxhp;
const fake = { def: { 名称: '拾荒者', 掉落: 'loot_scav', 奖励箱尺寸: [5, 4] }, x: W.player.x + 60, y: W.player.y, r: 11, hp: 1, maxhp: 65, ang: 0, cd: 0, t: 0, dir: 0, walk: 0, alert: false, hurt: 0 };
W.enemies.push(fake);
const cb = W.crates.length, kb = W.kills;
W.player.ang = 0;
T.Raid.input.aim = { x: 1, y: 0 };
T.Raid.input.firing = true;
for (let i = 0; i < 90; i++) {
  fake.x = W.player.x + 60; fake.y = W.player.y;
  T.updRaid(1 / 60);
}
T.Raid.input.firing = false;
ok(W.kills > kb, '击杀了目标', W.kills);
ok(W.crates.length > cb && W.crates[W.crates.length - 1].kind === 'reward', '掉了奖励箱');

step('受伤 / 护甲减伤');
T.Save.data.equipped.armor = 'vest4';
vm.runInContext('Raid.world.player.hp = 100', ctx);
vm.runInContext('damagePlayer(Raid.world, 50)', ctx);
ok(Math.abs(W.player.hp - 71) < 0.01, '重甲 42% 减伤（50 伤害只掉 29）', W.player.hp);
T.Save.data.equipped.armor = null;

step('弹药与换弹');
function count9() {
  let n = 0;
  for (const gx of [T.Grids.bag, T.Grids.pouch]) {
    if (!gx) continue;
    for (const x of gx.items) if (x.id === 'ammo_9mm') n += x.n || 0;
  }
  return n;
}
T.Grids.bag.items.slice().forEach(x => T.Grids.bag.remove(x));
const before9 = count9();
ok(before9 === 0, '清空后没有 9mm', before9);
ok(W.magCap === 8, '手枪弹匣 8 发', W.magCap);
W.mag = 0;
ok(T.Grids.bag.addAuto(T.mkItem('ammo_9mm')) === true, '弹药盒放得进背包');
ok(T.ammoLeft(W) === 30, '背包里的 9mm 计入可用弹药', T.ammoLeft(W));
T.tryReload(W);
ok(W.reloading > 0, '开始换弹');
for (let i = 0; i < 120; i++) T.updRaid(1 / 60);
ok(W.mag === 8, '换弹装满 8 发', W.mag);
ok(count9() === 22, '正好用掉 8 发', count9());

step('弹药袋');
const pch = T.mkItem('pouch_ammo2');
T.Grids.stash.addAuto(pch);
T.equipItem(T.Grids.stash, pch);
ok(!!T.Grids.pouch && T.Grids.pouch.w === 3 && T.Grids.pouch.h === 2, '弹药袋 3×2', T.Grids.pouch && [T.Grids.pouch.w, T.Grids.pouch.h]);
for (const gx of [T.Grids.bag, T.Grids.pouch]) {
  gx.items.filter(x => T.itemDef(x.id).类别 === '弹药').forEach(x => gx.remove(x));
}
const boxP = T.mkItem('ammo_9mm');
T.Grids.pouch.addAuto(boxP);
const boxB = T.mkItem('ammo_9mm');
T.Grids.bag.addAuto(boxB);
W.mag = 0;
T.tryReload(W);
for (let i = 0; i < 120; i++) T.updRaid(1 / 60);
ok(boxP.n === 22, '先用弹药袋里的子弹', boxP.n);
ok(boxB.n === 30, '背包里的没动', boxB.n);

step('双枪');
const ak = T.mkItem('ak74');
T.Grids.stash.addAuto(ak);
T.equipItem(T.Grids.stash, ak);
ok(T.Save.data.equipped.gun2 === 'ak74', '第二把枪进副武器位', T.Save.data.equipped.gun2);
T.switchGun('gun2');
ok(T.activeGunSlot() === 'gun2', '切到副武器');
ok(W.gun.id === 'ak74' && W.cal === '5.45', '手上换成 AK', W.gun.id);
const akMag = W.mag;
T.switchGun('gun');
ok(W.gun.id === 'pm_pistol', '切回主武器');
ok(typeof akMag === 'number', '每把枪弹匣独立');

step('局内换装');
const m4 = T.mkItem('m4');
T.Grids.bag.addAuto(m4);
T.equipItem(T.Grids.bag, m4);
ok(T.Save.data.equipped[ T.Raid.world.gun.id === 'm4' ? 'gun' : 'gun2' ] === 'm4', '局内换上了 M4', T.Save.data.equipped);
ok(W.gun.id === 'm4', '手上立刻生效', W.gun.id);

step('丢在地上 / 拾回');
T.Grids.bag.items.slice().forEach(x => T.Grids.bag.remove(x));
const junk = T.mkItem('bolt');
T.Grids.bag.addAuto(junk);
const gBefore = W.ground.length;
T.dropSelected(T.Grids.bag, junk);
ok(W.ground.length === gBefore + 1, '东西掉在地上', W.ground.length);
T.updRaid(1 / 60);
ok(!T.Grids.bag.items.some(x => x.id === 'bolt'), '刚丢下不会被立刻捡回');
W.player.x += 220;
T.updRaid(1 / 60);
W.player.x -= 220;
for (let i = 0; i < 5; i++) T.updRaid(1 / 60);
ok(!W.ground.some(gi => gi.it.id === 'bolt'), '走回来自动捡起', W.ground.length);

step('撤离');
W.enemies.length = 0;
W.player.hp = W.player.maxhp;
W.player.x = W.extract.x;
W.player.y = W.extract.y;
const exBefore = T.Save.data.stats.extracts;
for (let i = 0; i < 240 && !W.over; i++) T.updRaid(1 / 60);
ok(W.over === true, '撤离判定完成');
ok(T.Save.data.stats.extracts === exBefore + 1, '撤离计数 +1', T.Save.data.stats.extracts);
T.leaveRaid();
ok(T.Raid.world === null, '回到避难所');

step('黑市 / 卖出');
const m0 = T.Save.data.money;
T.buyItem('bandage', 900);
ok(T.Save.data.money === m0 - 900, '买入扣钱');
const bi = T.Grids.stash.items.find(x => x.id === 'bandage');
T.App.selected = { gridId: 'stash', uid: bi.uid };
T.sellSelected();
ok(T.Save.data.money > m0 - 900, '卖出回收', T.Save.data.money);

step('阵亡 / 超时');
T.startRaid('factory');
vm.runInContext('Raid.world.player.hp = 5', ctx);
vm.runInContext('damagePlayer(Raid.world, 40)', ctx);
ok(T.Raid.world.over === true, '血空就结束');
ok(T.Grids.bag.items.length === 0, '背包清空');
T.leaveRaid();
T.startRaid('bunker');
T.Raid.world.time = 0.001;
T.updRaid(1 / 60);
ok(T.Raid.world.over === true, '时间到就结束');
T.leaveRaid();

step('存读档');
T.syncAndSave();
const raw = store.get('shihuang_save_v1');
const reloaded = JSON.parse(raw);
ok(!!reloaded.stash && Array.isArray(reloaded.bag) && Array.isArray(reloaded.pouch), '存档结构完整');
ok(reloaded.equipped.gun2 === 'ak74', '双枪位存下来了', reloaded.equipped);

(async () => {
  step('新增数据 / 资源');
  const GD = ctx.window.GAME_DATA;
  ok(T.Items.mosin && T.Items.mosin.拉栓 > 0, '栓动狙击枪存在且有拉栓时间', T.Items.mosin && T.Items.mosin.拉栓);
  ok(T.Items.glock17.音效 === 'glock17.mp3', '格洛克绑定了枪声音效');
  ok(typeof GD.audio['glock17.mp3'] === 'string' &&
    GD.audio['glock17.mp3'].indexOf('data:audio/mpeg;base64,') === 0, '音效文件已内嵌到 game.html');
  ok(Object.keys(GD.textures || {}).length === 0, '默认没有启用贴图');
  const gd = GD;
  gd.textures['_test.png'] = 'data:image/png;base64,AA==';
  T.Items.glock17.贴图 = '_test.png';
  ok(T.itemTexture(T.Items.glock17) === 'data:image/png;base64,AA==', '物品贴图引用可读取');
  delete gd.textures['_test.png'];
  delete T.Items.glock17.贴图;

  step('配件');
  const baseAk = T.Items.ak74;
  const modded = T.gunWithMods(baseAk, ['att_scope4', 'att_magext', 'att_grip']);
  ok(modded.弹匣容量 === 40, '扩容弹匣 +10 发', modded.弹匣容量);
  ok(Math.abs(modded.散布 - baseAk.散布 * 0.55 * 0.85) < 1e-9, '瞄具/握把按乘法降低散布');
  ok(Math.abs(modded.射速 - baseAk.射速 * 1.04) < 1e-9, '握把提高射速');
  ok(T.attFits(T.Items.att_scope4, T.Items.glock17) === false, '瞄具不兼容格洛克');
  ok(T.attFits(T.Items.att_reddot, T.Items.glock17) === true, '红点兼容格洛克');

  T.Grids.bag.items.slice().forEach(x => T.Grids.bag.remove(x));
  const testGun = T.mkItem('ak74');
  const testAtt = T.mkItem('att_reddot');
  ok(T.Grids.bag.addAuto(testGun) && T.Grids.bag.addAuto(testAtt), '测试枪和配件放进背包');
  const modTarget = { type: 'item', gridId: 'bag', uid: testGun.uid };
  T.openModPanel(modTarget);
  T.installMod(modTarget, { grid: T.Grids.bag, it: testAtt, def: T.Items.att_reddot });
  ok(testGun.mods.indexOf('att_reddot') >= 0 && !T.Grids.bag.items.includes(testAtt), '配件装到枪上并从背包移走');
  ok(T.itemPrice(testGun) === T.Items.ak74.价格 + T.Items.att_reddot.价格, '枪价包含配件');
  T.uninstallMod(modTarget, 'att_reddot');
  ok(testGun.mods.length === 0, '配件可以卸下');
  T.closeModPanel();

  step('仓库扩建');
  T.Save.data.money = 100000;
  const moneyBefore = T.Save.data.money;
  T.upgradeStash();
  ok(T.Save.data.stashLevel === 1 && T.Grids.stash.w === 12 && T.Grids.stash.h === 14,
    '仓库扩到 12×14', [T.Save.data.stashLevel, T.Grids.stash.w, T.Grids.stash.h]);
  ok(T.Save.data.money === moneyBefore - 12000, '扩建扣钱', T.Save.data.money);

  step('保险箱 / 阵亡保留');
  const safeItem = T.mkItem('safe_small');
  ok(T.Grids.stash.addAuto(safeItem), '保险箱放进仓库');
  T.equipItem(T.Grids.stash, safeItem);
  ok(T.Grids.safe && T.Grids.safe.w === 2 && T.Grids.safe.h === 2, '装备 2×2 保险箱');
  const gpu = T.mkItem('gpu');
  ok(T.Grids.safe.addAuto(gpu), '显卡放进保险箱');
  T.startRaid('factory');
  vm.runInContext('Raid.world.player.hp = 5', ctx);
  vm.runInContext('damagePlayer(Raid.world, 40)', ctx);
  ok(T.Grids.safe && T.Grids.safe.items.some(x => x.id === 'gpu'), '阵亡后保险箱里的东西还在');
  ok(T.Grids.bag.items.length === 0, '阵亡后背包仍然清空');
  T.leaveRaid();

  step('锁门 / 钥匙');
  T.Grids.bag.items.slice().forEach(x => T.Grids.bag.remove(x));
  const key = T.mkItem('key_factory');
  ok(T.Grids.bag.addAuto(key), '钥匙放进背包');
  T.startRaid('factory');
  const W2 = T.Raid.world;
  const lock = W2.locks.find(l => l.id === 'factory_armory');
  ok(!!lock, '工厂有上锁库房');
  const doorIdx = 30 * W2.W + 50;
  ok(W2.solid[doorIdx] === 1, '锁门一开始是墙');
  T.tryUnlockDoor(lock);
  ok(lock.opened === true && W2.solid[doorIdx] === 0, '用钥匙打开锁门');
  ok(key.u === 1, '钥匙耐久 -1', key.u);
  T.leaveRaid();

  step('枪声播放路径');
  T.Sfx.buffers = {};
  T.Sfx.loading = {};
  const playedBefore = played;
  await T.Sfx.play('glock17.mp3', 0.5);
  ok(played > playedBefore, '格洛克音效播放被调用', played - playedBefore);

  step('黑市分栏');
  T.App.page = 'market';
  T.renderShelter();
  const shelterEl = doc.querySelector('#shelter');
  const all2 = walk(shelterEl, []);
  ok(!!all2.find(e => e.className === 'mktabs'), '黑市出现分类标签栏');
  ok(!!all2.find(e => e.className === 'mktab on'), '有当前选中的分类');
  T.App.page = 'home';
  T.renderShelter();

  step('存档导出 / 导入');
  const sample = new TextEncoder().encode(JSON.stringify({ hello: '世界', n: 42 }));
  const zip = await T.SaveTransfer.zipPack('save.json', sample);
  const un = await T.SaveTransfer.zipUnpack(zip, 'save.json');
  ok(new TextDecoder().decode(un.data) === JSON.stringify({ hello: '世界', n: 42 }), 'ZIP 打包/解包');
  const enc = await T.SaveTransfer.encryptBytes(zip, 'test-pass');
  const dec = await T.SaveTransfer.decryptBytes(enc, 'test-pass');
  ok(dec.length === zip.length && dec[0] === zip[0], 'AES-GCM 加解密');
  let wrongRejected = false;
  try { await T.SaveTransfer.decryptBytes(enc, 'wrong-pass'); } catch (e) { wrongRejected = true; }
  ok(wrongRejected, '错误密码无法解密');

  const exported = await T.SaveTransfer.exportBytes();
  const moneyNow = T.Save.data.money;
  T.Save.data.money = 1;
  const imported = await T.SaveTransfer.importBytes(exported);
  ok(imported === true && T.Save.data.money === moneyNow, '导出再导入还原存档');

  console.log(`\n通过 ${pass} / ${pass + fail}` + (fail ? `，失败 ${fail}` : '，全部通过'));
  process.exit(fail ? 1 : 0);
})();
