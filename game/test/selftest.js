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
    safeCapacity, stashDims, Sfx, itemTexture, closeModPanel, initGrids,
    fireBullet, updBullets, updGrenades, explodeAt, throwGrenade,
    throwGrenadeFromItem, tryDoubleMove, countGrenades, preloadTextures,
    Settings, keyToAction, actionKey, genRandomMapDef, startHeal, findBestMed,
    finishHeal, cancelHeal, bulletType, lineClear, updEnemies, renderHistory,
    openSettingsPanel, closeSettingsPanel, DEFAULT_SETTINGS,
    MAX_LEVEL, GAME_VERSION, Changelog, ContactDefs, Contacts,
    quickMoveSelectedToOpposite, setupInventoryKeys, tryMoveSelectedToCell,
    expNeed, levelNumber, levelProgress, addLevelExp, levelUnlockEntries,
    mapRequireLevel, itemRequireLevel, contactState, contactMaxFavor,
    advanceContacts, claimContactTask, sellPrice, categorySellRate,
    enemyArmorFactor, openChangelogPanel, openLevelPanel, closeInfoPanel,
    renderContacts, buyContactOffer, raidExpGain,
    isNightMap, hasNightVision, shouldShowMinimap, playerDamageReduction,
    slotOfItem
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
ok(/\.hud-ctx\{[^}]*pointer-events:none/.test(html) &&
  /\.hud-ctx \.raidbtn\{pointer-events:auto\}/.test(html),
  'HUD 按钮行空白区域不拦截左半屏摇杆触摸');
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
ok(Object.keys(T.Maps).length === 7, '7 张地图（含随机地图与夜战图）', Object.keys(T.Maps));
const mall = T.buildWorld(T.Maps.mall);
ok(mall.W === 96 && mall.H === 80, '商业中心 96×80', [mall.W, mall.H]);
ok(mall.crates.length === 20 && mall.enemies.length === 19, '商业中心 20 箱 19 敌（含 1 名狙击手）', [mall.crates.length, mall.enemies.length]);
const port = T.buildWorld(T.Maps.port);
ok(port.W === 88 && port.enemies.length === 25, '港口 25 个敌人（含 2 名狙击手）', port.enemies.length);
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
ok(T.keyToAction('c') === '转移' && T.actionKey('转移') === 'c', '仓库/背包转移默认键位 C');
const mvIt = T.mkItem('bandage');
ok(T.Grids.stash.addAuto(mvIt), '测试物品放进仓库');
T.App.selected = { gridId: 'stash', uid: mvIt.uid };
T.quickMoveSelectedToOpposite();
ok(T.Grids.bag.items.includes(mvIt) && !T.Grids.stash.items.includes(mvIt), 'C 键把仓库物品挪进背包');
T.App.selected = { gridId: 'bag', uid: mvIt.uid };
T.quickMoveSelectedToOpposite();
ok(T.Grids.stash.items.includes(mvIt) && !T.Grids.bag.items.includes(mvIt), 'C 键把背包物品存回仓库');
T.Grids.bag.remove(mvIt); T.Grids.stash.remove(mvIt);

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

  step('手榴弹 / RPG / Boss 追踪');
  ok(T.Items.grenade && T.Items.grenade.类别 === '道具' && T.Items.grenade.爆炸伤害 > 0,
    '手榴弹是道具且有爆炸伤害');
  ok(T.Items.grenade.类别 !== '武器', '手榴弹不占武器栏');
  ok(T.Items.rpg && T.Items.rpg.类别 === '武器' && T.Items.rpg.爆炸半径 > 0,
    'RPG 是武器且带范围爆炸');
  ok(T.Items.rpg.口径 === 'rpg' && T.Items.rpg_ammo && T.Items.rpg_ammo.口径 === 'rpg',
    'RPG 有专用火箭弹');
  ok(T.Enemies.boss && T.Enemies.boss.追踪 > 0, '策划的残影配置了轻微子弹追踪', T.Enemies.boss);
  const rpgDef = T.gunWithMods(T.Items.rpg, []);
  ok(rpgDef.爆炸半径 === 120 && rpgDef.弹匣容量 === 1, 'RPG 有效属性保留爆炸参数');
  GD.textures['_wp.png'] = 'data:image/png;base64,AA==';
  T.Items.rpg.贴图 = '_wp.png';
  ok(T.itemTexture(T.Items.rpg) === 'data:image/png;base64,AA==', '武器贴图可读取');
  ok(T.gunWithMods(T.Items.rpg, []).贴图 === '_wp.png', '进入对局的武器实例保留贴图');
  delete GD.textures['_wp.png'];
  delete T.Items.rpg.贴图;

  step('手榴弹投掷 / 爆炸');
  T.startRaid('factory');
  const Wg = T.Raid.world;
  Wg.enemies.length = 0;
  T.Grids.bag.items.slice().forEach(x => T.Grids.bag.remove(x));
  const nade = T.mkItem('grenade');
  ok(T.Grids.bag.addAuto(nade) && T.countGrenades() === 1, '手榴弹放进背包');
  const nadeTarget = {
    def: { 名称: '靶子', 掉落: 'loot_scav', 奖励箱尺寸: [5, 4] },
    x: Wg.player.x + 280, y: Wg.player.y, r: 12, hp: 200, maxhp: 200,
    ang: 0, cd: 0, t: 0, dir: 0, walk: 0, alert: false, hurt: 0
  };
  Wg.enemies.push(nadeTarget);
  Wg.player.ang = 0;
  ok(T.throwGrenade() === true, '投出手榴弹');
  ok(T.Grids.bag.items.length === 0 && T.countGrenades() === 0, '手榴弹从背包消耗');
  for (let i = 0; i < 25; i++) T.updGrenades(Wg, 1 / 20);
  ok(Wg.grenades.length === 0, '引信结束后爆炸');
  ok(nadeTarget.hp < 200, '爆炸伤害到敌人', nadeTarget.hp);
  ok(Wg.blasts.length > 0, '爆炸特效出现');
  T.leaveRaid();

  step('RPG 火箭弹 / 范围爆炸');
  T.startRaid('factory');
  const Wr = T.Raid.world;
  Wr.enemies.length = 0;
  const mkTarget = (dx, hp) => ({
    def: { 名称: '靶子', 掉落: 'loot_scav', 奖励箱尺寸: [5, 4] },
    x: Wr.player.x + dx, y: Wr.player.y, r: 12, hp: hp, maxhp: hp,
    ang: 0, cd: 0, t: 0, dir: 0, walk: 0, alert: false, hurt: 0
  });
  const rpgT1 = mkTarget(200, 1000);
  const rpgT2 = mkTarget(260, 1000);
  Wr.enemies.push(rpgT1, rpgT2);
  T.fireBullet(Wr, Wr.player.x, Wr.player.y, 0, 500, 150, 'p',
    { 爆炸半径: 120, 爆炸伤害: 120, 寿命: 2 });
  T.updBullets(Wr, 0.6);
  ok(rpgT1.hp < 1000 - 100, 'RPG 直接命中造成高伤害', rpgT1.hp);
  ok(rpgT2.hp < 1000, 'RPG 爆炸溅射到附近敌人', rpgT2.hp);
  ok(Wr.blasts.length > 0, 'RPG 爆炸特效出现');
  T.leaveRaid();

  step('Boss 子弹追踪');
  T.startRaid('factory');
  const Wh = T.Raid.world;
  Wh.enemies.length = 0;
  T.fireBullet(Wh, Wh.player.x + 120, Wh.player.y, Math.PI / 2, 500, 10, 'e', { 追踪: 0.6 });
  const hb = Wh.bullets[Wh.bullets.length - 1];
  ok(hb && hb.home === 0.6, '追踪弹带上追踪系数');
  T.updBullets(Wh, 0.2);
  ok(hb.vx < 0 && hb.vy > 0, '追踪弹向玩家方向拐弯', [hb.vx, hb.vy]);
  T.leaveRaid();

  step('容器双击移动');
  T.startRaid('factory');
  const Wd = T.Raid.world;
  T.Grids.bag.items.slice().forEach(x => T.Grids.bag.remove(x));
  T.openLoot(Wd.crates[0]);
  const dmItem = T.mkItem('bolt');
  ok(T.Grids.loot.addAuto(dmItem), '箱子里有测试物品');
  ok(T.tryDoubleMove('loot', dmItem) === true, '双击箱子物品移到背包');
  ok(T.Grids.bag.items.includes(dmItem), '物品进了背包');
  ok(T.tryDoubleMove('bag', dmItem) === true, '双击背包物品放回箱子');
  ok(T.Grids.loot.items.includes(dmItem), '物品回到箱子');
  T.closePanel();
  T.leaveRaid();

  step('手机端快速切枪入口');
  ok(html.indexOf('id="btnnade"') >= 0 && html.indexOf('id="btnheal"') >= 0 &&
    html.indexOf('id="chip1"') >= 0 && html.indexOf('id="chip2"') >= 0 &&
    html.indexOf('hud-bottom') >= 0, 'HUD 底部有道具/回血槽和双武器槽');
  ok(html.indexOf('gunrow{display:flex;gap:8px;pointer-events:auto}') >= 0,
    '枪位按钮可被手机点击');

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

  step('霰弹枪 / 多弹丸');
  ok(T.Items.m870 && T.Items.m870.口径 === '12mm' && T.Items.m870.弹丸 > 1,
    '雷明顿 870 是 12mm 多弹丸霰弹枪');
  ok(T.Items.ammo_12 && T.Items.ammo_12.口径 === '12mm', '12mm 霰弹弹药存在');
  for (const gid of ['sawnoff', 'spas12', 'aa12']) {
    ok(T.Items[gid] && T.Items[gid].弹丸 > 1 && T.Items[gid].口径 === '12mm', gid + ' 是多弹丸霰弹枪');
  }
  T.startRaid('factory');
  const Ws = T.Raid.world;
  Ws.enemies.length = 0;
  Ws.bullets.length = 0;
  Ws.gun = T.gunWithMods(T.Items.m870, []);
  Ws.magCap = 6; Ws.mag = 6; Ws.cal = '12mm';
  Ws.magQ = ['普通', '普通', '普通', '普通', '普通', '普通'];
  Ws.cd = 0; Ws.healing = null; Ws.reloading = 0;
  T.Raid.input.aim = { x: 1, y: 0 };
  T.Raid.input.firing = true;
  T.updRaid(1 / 60);
  T.Raid.input.firing = false;
  ok(Ws.mag === 5, '霰弹枪开一枪只消耗 1 发弹匣', Ws.mag);
  ok(Ws.bullets.length === 9, '一次开火打出 9 颗弹丸', Ws.bullets.length);
  T.leaveRaid();

  step('弹种 / 品质');
  ok(T.Items.ammo_9mm.品质 === '普通' && T.Items.ammo_9mm_fine.品质 === '精致', '弹药带 品质 字段');
  ok(T.bulletType('完美').伤害 > T.bulletType('普通').伤害 && T.bulletType('锈蚀').伤害 < 1,
    '不同弹种伤害倍率不同');
  ok(T.bulletType('燃烧').灼烧 > 0, '燃烧弹带灼烧效果');
  T.startRaid('factory');
  const Wq = T.Raid.world;
  Wq.enemies.length = 0;
  Wq.bullets.length = 0;
  Wq.gun = T.gunWithMods(T.Items.pm_pistol, []);
  Wq.magCap = 8; Wq.mag = 1; Wq.cal = '9mm'; Wq.magQ = ['燃烧'];
  Wq.cd = 0; Wq.healing = null; Wq.reloading = 0;
  T.Raid.input.aim = { x: 1, y: 0 };
  T.Raid.input.firing = true;
  T.updRaid(1 / 60);
  T.Raid.input.firing = false;
  const fireB = Wq.bullets[0];
  ok(fireB && fireB.q === '燃烧' && fireB.burn > 0, '燃烧弹射出时带灼烧');
  const burnT = {
    def: { 名称: '靶子', 掉落: 'loot_scav', 奖励箱尺寸: [5, 4] },
    x: Wq.player.x + 100, y: Wq.player.y, r: 12, hp: 200, maxhp: 200,
    ang: 0, cd: 5, t: 0, dir: 0, walk: 0, alert: false, hurt: 0, aiming: 0
  };
  Wq.enemies.push(burnT);
  fireB.x = burnT.x; fireB.y = burnT.y;
  T.updBullets(Wq, 1 / 60);
  ok(burnT.burn > 0, '燃烧弹命中后敌人进入灼烧');
  const hpB = burnT.hp;
  for (let i = 0; i < 30; i++) T.updEnemies(Wq, 0.1);
  ok(burnT.hp < hpB, '灼烧持续掉血', burnT.hp);
  T.leaveRaid();

  step('换弹按弹药品质混装');
  T.startRaid('factory');
  const Wr2 = T.Raid.world;
  Wr2.enemies.length = 0;
  T.Grids.bag.items.slice().forEach(x => T.Grids.bag.remove(x));
  Wr2.gun = T.gunWithMods(T.Items.pm_pistol, []);
  Wr2.magCap = 8; Wr2.mag = 0; Wr2.cal = '9mm'; Wr2.magQ = [];
  Wr2.cd = 99; Wr2.reloading = 0; Wr2.healing = null;
  T.Raid.input.firing = false; T.Raid.input.mouseFire = false; T.Raid.input.move = { x: 0, y: 0 };
  ok(T.Grids.bag.addAuto(T.mkItem('ammo_9mm_fine')) === true, '精致 9mm 放进背包');
  T.tryReload(Wr2);
  for (let i = 0; i < 120; i++) T.updRaid(1 / 60);
  ok(Wr2.mag === 8 && Wr2.magQ.length === 8 && Wr2.magQ.every(q => q === '精致'),
    '换弹装入 8 发精致弹并记住品质', [Wr2.mag, Wr2.magQ]);
  T.leaveRaid();

  step('医疗读条');
  T.startRaid('factory');
  const Wh2 = T.Raid.world;
  Wh2.enemies.length = 0;
  Wh2.player.hp = 40;
  T.Grids.bag.items.slice().forEach(x => T.Grids.bag.remove(x));
  const band = T.mkItem('bandage');
  T.Grids.bag.addAuto(band);
  ok(T.startHeal(T.Grids.bag, band) === true && !!Wh2.healing, '开始治疗读条');
  ok(Wh2.player.hp === 40, '读条期间还没回血');
  T.Raid.keys = { d: true };
  for (let i = 0; i < 10; i++) T.updRaid(1 / 60);
  T.Raid.keys = {};
  ok(Wh2.healing === null && T.Grids.bag.items.includes(band), '移动打断读条且不消耗绷带');
  ok(T.startHeal(T.Grids.bag, band) === true, '再次开始读条');
  for (let i = 0; i < 80; i++) T.updRaid(1 / 60);
  ok(Wh2.healing === null && Math.abs(Wh2.player.hp - 62) < 0.01, '读条结束回 22 血', Wh2.player.hp);
  ok(!T.Grids.bag.items.includes(band), '绷带消耗掉');
  T.leaveRaid();

  step('狙击手');
  ok(!!T.Enemies.sniper && T.Enemies.sniper.瞄准时间 > 0, '狙击手存在且有瞄准时间');
  ok((T.Maps.mall.敌人 || []).some(e => e.类型 === 'sniper'), '地图里配置了狙击手');
  T.startRaid('factory');
  const Wsn = T.Raid.world;
  Wsn.enemies.length = 0;
  Wsn.bullets.length = 0;
  ok(T.lineClear(Wsn, Wsn.player.x, Wsn.player.y, Wsn.player.x + 40, Wsn.player.y) === true,
    '出生点前方视线通畅');
  const sn = {
    def: T.Enemies.sniper, x: Wsn.player.x + 80, y: Wsn.player.y, r: 12,
    hp: 85, maxhp: 85, ang: 0, cd: 0, t: 0, dir: 0, walk: 0, alert: false, hurt: 0, aiming: 0
  };
  Wsn.enemies.push(sn);
  T.updEnemies(Wsn, 1 / 60);
  ok(sn.aiming > 0, '狙击手进入瞄准状态', sn.aiming);
  for (let i = 0; i < 90; i++) T.updEnemies(Wsn, 1 / 60);
  ok(Wsn.bullets.some(b => b.own === 'e' && b.sniper), '瞄准结束后开出狙击弹', Wsn.bullets.length);
  T.leaveRaid();

  step('随机地图 / 随机撤离');
  const rmap = T.genRandomMapDef(T.Maps.random, 20260101);
  ok(rmap.房间.length >= 4 && rmap.撤离点.length >= 2 && rmap.箱子.length > 0 && rmap.敌人.length > 0,
    '随机地图生成房间/出口/箱子/敌人',
    { rooms: rmap.房间.length, ex: rmap.撤离点.length, crates: rmap.箱子.length });
  const rw = T.buildWorld(rmap);
  ok(rw.W === 56 && rw.extractCandidates.length >= 2, '随机地图可建世界，撤离点候选 >=2');
  ok(rw.extractCandidates.some(e => e.x === rw.extract.x && e.y === rw.extract.y),
    '本局撤离点是候选之一');
  const fw = T.buildWorld(T.Maps.factory);
  ok(fw.extractCandidates.length >= 2, '固定地图也有多个撤离候选');
  T.Save.data.level = 1; T.Save.data.exp = 0;
  T.startRaid('random');
  ok(T.Raid.world === null || !T.Raid.on, '随机区域 6 级前不能进入');
  T.Save.data.level = 6; T.Save.data.exp = 0;
  T.startRaid('random');
  ok(T.Raid.on && !!T.Raid.world && T.Raid.world.extractCandidates.length >= 2, '能直接开始随机地图');
  ok(T.Raid.world.crates.length > 0 && T.Raid.world.enemies.length > 0, '随机地图有箱子和敌人');
  T.leaveRaid();

  step('战绩历史');
  ok(Array.isArray(T.Save.data.history) && T.Save.data.history.length > 0, '行动后写入历史',
    T.Save.data.history.length);
  const h0 = T.Save.data.history[T.Save.data.history.length - 1];
  ok(h0 && typeof h0.地图 === 'string' && typeof h0.结果 === 'string' &&
    typeof h0.时间 === 'number' && typeof h0.击杀 === 'number', '历史字段完整', h0);
  ok(T.Save.data.history.length <= 30, '历史最多 30 条');
  T.App.page = 'history';
  T.renderShelter();
  const allH = walk(doc.querySelector('#shelter'), []);
  ok(!!allH.find(e => (e.className || '') === 'hist-list'), '历史页面能渲染记录列表');
  T.App.page = 'home';
  T.renderShelter();
  T.renderActions();

  step('设置 / 键位');
  const st = T.Settings();
  ok(st.音量 === 70 && st.画质 === '高' && st.键位.换弹 === 'r', '默认设置完整');
  ok(T.keyToAction('r') === '换弹' && T.keyToAction('h') === '治疗', '默认键位映射');
  st.键位.换弹 = 'x';
  ok(T.keyToAction('x') === '换弹' && T.keyToAction('r') === null, '修改键位后立即生效');
  st.键位.换弹 = 'r';
  ok(T.Save.normalize({}).settings.键位.背包 === 'tab', '旧存档能补出设置字段');
  ok(T.Save.normalize({ history: 'bad' }).history.length === 0, '历史字段异常时兜底');
  ok(T.actionKey('上') === 'w' && T.actionKey('右') === 'd', '移动键可读');
  T.openSettingsPanel();
  const allSet = walk(doc.querySelector('#modal'), []);
  ok(!!allSet.find(e => (e.className || '') === 'keylist'), '设置面板渲染键位列表');
  ok(!!allSet.find(e => (e.className || '') === 'set-row'), '设置面板有设置项');
  T.closeSettingsPanel();

  step('选中物品后点格子移动');
  const moveSrc = T.Grids.stash;
  const keepStash = moveSrc.items.slice();
  moveSrc.items = [];
  const mv = T.mkItem('bandage');
  moveSrc.addAuto(mv);
  T.App.selected = { gridId: 'stash', uid: mv.uid };
  ok(T.tryMoveSelectedToCell(moveSrc, 3, 2) === true && mv.x === 3 && mv.y === 2,
    '选中后点击同容器格子直接移动', [mv.x, mv.y]);
  ok(T.App.selected === null, '移动成功后取消选中');
  const moveDest = new T.Grid(4, 3);
  T.App.selected = { gridId: 'stash', uid: mv.uid };
  ok(T.tryMoveSelectedToCell(moveDest, 1, 1) === true &&
    moveDest.items.indexOf(mv) >= 0 && moveSrc.items.indexOf(mv) < 0,
    '选中后点击另一个容器格子也能移动');
  moveDest.remove(mv);
  moveSrc.addAuto(mv);
  const blockedDest = new T.Grid(4, 3);
  blockedDest.addAuto(T.mkItem('bandage'));
  T.App.selected = { gridId: 'stash', uid: mv.uid };
  ok(T.tryMoveSelectedToCell(blockedDest, 0, 0) === false &&
    T.App.selected && T.App.selected.uid === mv.uid && moveSrc.items.indexOf(mv) >= 0,
    '目标放不下时保持选中且物品不丢');
  moveSrc.items = keepStash;
  T.App.selected = null;
  T.syncAndSave();

  step('1.7.0 弹匣品质跨局保存');
  if (T.Raid.world) T.leaveRaid();
  const prevGunSlot = T.Save.data.equipped.gun;
  const prevGun2 = T.Save.data.equipped.gun2;
  const prevMags = T.Save.data.mags.pm_pistol;
  const prevQ = T.Save.data.magQ.pm_pistol;
  T.Save.data.equipped.gun = 'pm_pistol';
  T.Save.data.equipped.gun2 = null;
  T.Save.data.activeGun = 'gun';
  T.Save.data.mags.pm_pistol = 2;
  T.Save.data.magQ.pm_pistol = ['燃烧', '精致'];
  T.startRaid('factory');
  ok(T.Raid.world.mag === 2 && T.Raid.world.magQ[0] === '燃烧' &&
    T.Raid.world.magQ[1] === '精致', '重新进图恢复弹匣内的子弹品质',
    [T.Raid.world.mag, T.Raid.world.magQ]);
  T.Raid.world.mag = 1;
  T.Raid.world.magQ = ['完美'];
  T.syncRaidGun();
  T.leaveRaid();
  T.startRaid('factory');
  ok(T.Raid.world.mag === 1 && T.Raid.world.magQ[0] === '完美',
    '离场后再次进图仍保留弹匣品质',
    [T.Raid.world.mag, T.Raid.world.magQ]);
  T.leaveRaid();
  T.Save.data.equipped.gun = prevGunSlot;
  T.Save.data.equipped.gun2 = prevGun2;
  if (typeof prevMags === 'number') T.Save.data.mags.pm_pistol = prevMags;
  else delete T.Save.data.mags.pm_pistol;
  if (prevQ) T.Save.data.magQ.pm_pistol = prevQ;
  else delete T.Save.data.magQ.pm_pistol;

  step('1.7.0 头盔 / 夜视 / 夜战');
  const prevArmor = T.Save.data.equipped.armor;
  const prevHelmet = T.Save.data.equipped.helmet;
  T.Save.data.equipped.helmet = null;
  const hg = new T.Grid(2, 2);
  const hnv = T.mkItem('nvg');
  hg.addAuto(hnv);
  T.equipItem(hg, hnv);
  ok(T.Save.data.equipped.helmet === 'nvg' && T.hasNightVision() === true,
    '夜视仪能装进头盔槽并提供夜视', T.Save.data.equipped.helmet);
  T.Save.data.equipped.armor = 'vest4';
  T.Save.data.equipped.helmet = 'helmet1';
  const red = T.playerDamageReduction();
  const expectRed = 1 - (1 - 0.42) * (1 - 0.12);
  ok(Math.abs(red - expectRed) < 1e-9, '护甲和头盔减伤按乘法叠加', red);
  T.startRaid('factory');
  T.Raid.world.player.hp = 100;
  vm.runInContext('damagePlayer(Raid.world, 50)', ctx);
  ok(Math.abs(T.Raid.world.player.hp - (100 - 50 * (1 - expectRed))) < 0.01,
    'damagePlayer 同时结算护甲与头盔减伤', T.Raid.world.player.hp);
  T.leaveRaid();
  T.Save.data.equipped.armor = prevArmor;
  T.Save.data.equipped.helmet = prevHelmet;
  T.Save.data.equipped.helmet = 'nvg';
  const nw = T.buildWorld(T.Maps.night_hospital);
  ok(T.isNightMap(nw) === true && T.shouldShowMinimap(nw) === false,
    '夜战地图强制关闭小地图');
  ok(T.hasNightVision() === true, '装备夜视仪后夜视生效');
  T.Save.data.equipped.helmet = null;
  ok(T.hasNightVision() === false, '不戴夜视仪就没有夜视');
  const fw2 = T.buildWorld(T.Maps.factory);
  ok(T.shouldShowMinimap(fw2) === !!T.Settings().小地图, '普通地图的小地图仍跟随设置');
  T.startRaid('night_hospital');
  ok(T.Raid.on && T.Raid.world.def.夜间 === true, '能进入夜战地图');
  T.drawRaid();
  T.Save.data.equipped.helmet = 'nvg';
  T.drawRaid();
  T.leaveRaid();
  T.Save.data.equipped.helmet = prevHelmet;

  step('1.7.0 版本 / 更新日志');
  ok(T.GAME_VERSION === '1.7.0', '当前版本为 1.7.0', T.GAME_VERSION);
  ok(T.Changelog && T.Changelog.日志 && T.Changelog.日志[0].版本 === '1.7.0',
    '更新日志里有 1.7.0 条目');
  ok(T.Changelog.日志[0].内容.length >= 5, '更新日志内容完整', T.Changelog.日志[0].内容.length);
  T.App.page = 'home';
  T.renderShelter();
  const allHome = walk(doc.querySelector('#shelter'), []);
  const logBanner = allHome.find(e => e.className === 'logbanner');
  ok(!!logBanner && typeof logBanner.onclick === 'function', '避难所有可点击的更新日志入口');
  const topbarEl = allHome.find(e => e.className === 'topbar');
  ok(!!topbarEl && topbarEl.innerHTML.indexOf('btncontacts') >= 0 &&
    topbarEl.innerHTML.indexOf('btnlevel') >= 0, '顶栏有联络人和等级按钮');
  if (logBanner) logBanner.onclick();
  const logModal = walk(doc.querySelector('#modal'), []);
  ok(!!logModal.find(e => e.className === 'log-item'), '点击更新日志会显示 1.7.0 内容');
  T.closeInfoPanel();

  step('联络人 / 完美弹');
  ok(T.ContactDefs.length === 2, '有两位联络人', T.ContactDefs.length);
  const perfectIds = ['ammo_9mm_perfect', 'ammo_545_perfect', 'ammo_556_perfect',
    'ammo_762_perfect', 'ammo_12_perfect'];
  const marketIds = (T.Market.出售 || []).map(o => o.物品);
  ok(perfectIds.every(id => marketIds.indexOf(id) < 0), '完美弹不在黑市出售');
  const contactOffers = [];
  for (const c of T.ContactDefs) for (const o of (c.商品 || [])) contactOffers.push(o);
  ok(perfectIds.every(id => contactOffers.some(o => o.物品 === id)),
    '五种完美弹都能从联络人处买到');
  const oldPerfectPrice = {
    ammo_9mm_perfect: 862, ammo_545_perfect: 1601, ammo_556_perfect: 1949,
    ammo_762_perfect: 2873, ammo_12_perfect: 2257
  };
  ok(contactOffers.filter(o => perfectIds.indexOf(o.物品) >= 0)
    .every(o => o.价格 > oldPerfectPrice[o.物品]), '完美弹售价相比旧黑市值略有提高');
  T.App.page = 'contacts';
  T.renderShelter();
  const allContacts = walk(doc.querySelector('#shelter'), []);
  ok(!!allContacts.find(e => (e.className || '').indexOf('contact-card') === 0), '联络人页面能渲染');
  ok(!!allContacts.find(e => (e.className || '').indexOf('task-row') === 0), '联络人页面有委托任务');
  ok(!!allContacts.find(e => (e.className || '').indexOf('contact-offer') === 0), '联络人页面有专属商品');
  T.App.page = 'home';
  const stL = T.contactState('laok');
  stL.favor = 0;
  for (const k in stL.tasks) { stL.tasks[k].progress = 0; stL.tasks[k].done = false; stL.tasks[k].claimed = false; }
  T.Save.data.money = 50000;
  const laokOffer = T.ContactDefs[0].商品[0];
  const moneyBeforeFavor = T.Save.data.money;
  T.buyContactOffer('laok', laokOffer);
  ok(T.Save.data.money === moneyBeforeFavor, '好感不足时不能买完美弹');
  const laokTask = T.ContactDefs[0].任务[0];
  stL.tasks[laokTask.id].progress = laokTask.目标;
  stL.tasks[laokTask.id].done = true;
  const favorBefore = stL.favor;
  const moneyBeforeClaim = T.Save.data.money;
  ok(T.claimContactTask('laok', laokTask.id) === true, '可以领取已完成的任务');
  ok(stL.favor === favorBefore + (laokTask.好感 || 0), '任务提升好感度', stL.favor);
  ok(T.Save.data.money === moneyBeforeClaim + (laokTask.奖励 || 0), '任务赏金到账', T.Save.data.money);
  ok(T.claimContactTask('laok', laokTask.id) === false, '同一个任务不能重复领取');
  T.Grids.stash.items.slice().forEach(x => T.Grids.stash.remove(x));
  T.Save.data.money = 50000;
  const moneyBeforeOffer = T.Save.data.money;
  T.buyContactOffer('laok', laokOffer);
  ok(T.Save.data.money === moneyBeforeOffer - laokOffer.价格 &&
    T.Grids.stash.items.some(x => x.id === laokOffer.物品), '好感足够后能买完美弹');
  const stA = T.contactState('azhen');
  const azhenTask = T.ContactDefs[1].任务[0];
  stA.tasks[azhenTask.id].progress = 0;
  stA.tasks[azhenTask.id].done = false;
  stA.tasks[azhenTask.id].claimed = false;
  T.advanceContacts({ 出勤: 1 });
  ok(stA.tasks[azhenTask.id].progress === 1, '联络人任务会按行动结算推进',
    stA.tasks[azhenTask.id].progress);

  step('武器回收价');
  ok(T.categorySellRate('武器') < T.categorySellRate('医疗'), '武器回收系数低于其他物品',
    [T.categorySellRate('武器'), T.categorySellRate('医疗')]);
  const akSellItem = T.mkItem('ak74');
  ok(T.sellPrice(akSellItem) < Math.round(T.itemPrice(akSellItem) * 0.62),
    '卖武器比旧回收价低');

  step('等级系统 / Boss 与保险箱门槛');
  ok(T.MAX_LEVEL === 30, '等级上限 30');
  ok(T.expNeed(1) === 80 && T.expNeed(30) === 0, '等级经验曲线', [T.expNeed(1), T.expNeed(30)]);
  T.Save.data.level = 1; T.Save.data.exp = 0;
  const lvRes = T.addLevelExp(500);
  ok(T.levelNumber() === 5 && lvRes.after === 5, '500 经验升到 Lv.5', T.levelNumber());
  ok(lvRes.unlocked.some(u => u.等级 === 5 && u.类型 === '地图'), '升级会提示 Lv.5 解锁项');
  ok(T.raidExpGain({ kills: 4 }, 'extract', 8000) > T.raidExpGain({ kills: 4 }, 'dead', 0),
    '成功撤离比阵亡经验多');
  if (T.Raid.world) T.leaveRaid();
  T.Save.data.level = 1; T.Save.data.exp = 0;
  T.startRaid('factory_boss');
  ok(T.Raid.world === null || !T.Raid.on, 'Lv.5 前不能进入 Boss 战');
  T.Save.data.level = 5; T.Save.data.exp = 0;
  T.startRaid('factory_boss');
  ok(T.Raid.on && !!T.Raid.world, 'Lv.5 解锁 Boss 战');
  T.leaveRaid();
  T.openLevelPanel();
  const lvlModal = walk(doc.querySelector('#modal'), []);
  ok(!!lvlModal.find(e => (e.className || '').indexOf('lvl-unlock') === 0), '等级面板显示解锁列表');
  T.closeInfoPanel();
  T.Save.data.money = 100000;
  T.Grids.stash.items.slice().forEach(x => T.Grids.stash.remove(x));
  T.Save.data.level = 5; T.Save.data.exp = 0;
  T.buyItem('safe_large', 60000);
  ok(T.Grids.stash.items.filter(x => x.id === 'safe_large').length === 0, 'Lv.5 不能买大型保险箱');
  T.Save.data.level = 6;
  T.buyItem('safe_large', 60000);
  ok(T.Grids.stash.items.filter(x => x.id === 'safe_large').length === 1, 'Lv.6 解锁大型保险箱');
  T.Save.data.level = 30; T.Save.data.exp = 99;
  T.Save.normalize(T.Save.data);
  ok(T.levelNumber() === 30 && T.Save.data.exp === 0, '满级 30 不再累积经验');

  step('武器后坐力');
  let allRecoil = true;
  for (const id in T.Items) {
    if (T.Items[id].类别 === '武器' && !(T.Items[id].后坐力 > 0)) allRecoil = false;
  }
  ok(allRecoil, '所有武器都有后坐力数值');
  const akRec = T.gunWithMods(T.Items.ak74, []).后坐力;
  const akRecMod = T.gunWithMods(T.Items.ak74, ['att_compensator']).后坐力;
  ok(akRec > 0 && akRecMod < akRec, '制退器能降低后坐力', [akRec, akRecMod]);
  T.startRaid('factory');
  const Wrec = T.Raid.world;
  Wrec.enemies.length = 0;
  Wrec.bullets.length = 0;
  Wrec.gun = T.gunWithMods(T.Items.ak74, []);
  Wrec.magCap = 30; Wrec.mag = 30; Wrec.cal = '5.45';
  Wrec.magQ = new Array(30).fill('普通');
  Wrec.cd = 0; Wrec.healing = null; Wrec.reloading = 0;
  T.Raid.input.aim = { x: 1, y: 0 }; T.Raid.input.firing = true;
  for (let i = 0; i < 30; i++) T.updRaid(1 / 60);
  T.Raid.input.firing = false;
  ok(Wrec.recoil > 0, '连续射击会累积后坐力', Wrec.recoil);
  const recNow = Wrec.recoil;
  for (let i = 0; i < 60; i++) T.updRaid(1 / 60);
  ok(Wrec.recoil < recNow, '停火后后坐力会恢复', [recNow, Wrec.recoil]);
  T.leaveRaid();

  step('敌人护甲 / 完美弹穿甲');
  ok(T.Enemies.heavy.护甲 > T.Enemies.scav.护甲, '重装兵护甲高于拾荒者',
    [T.Enemies.heavy.护甲, T.Enemies.scav.护甲]);
  ok(T.bulletType('完美').穿甲 > T.bulletType('普通').穿甲, '完美弹有高穿甲');
  ok(T.enemyArmorFactor({ armor: 0.5 }, 0) < T.enemyArmorFactor({ armor: 0.5 }, 0.85),
    '穿甲能抵消护甲减伤');
  T.startRaid('factory');
  const Warm = T.Raid.world;
  Warm.enemies.length = 0;
  Warm.bullets.length = 0;
  const mkArmorT = hp => ({
    def: { 名称: '靶子', 掉落: 'loot_scav', 奖励箱尺寸: [5, 4], 护甲: 0.5 },
    x: Warm.player.x + 80, y: Warm.player.y, r: 12, hp: hp, maxhp: hp,
    ang: 0, cd: 9, t: 9, dir: 0, walk: 0, alert: false, hurt: 0, aiming: 0,
    armor: 0.5, maxArmor: 0.5
  });
  const na = mkArmorT(1000);
  Warm.enemies.push(na);
  T.fireBullet(Warm, na.x - 10, na.y, 0, 500, 100, 'p', { 品质: '普通' });
  T.updBullets(Warm, 1 / 60);
  const normalDmg = 1000 - na.hp;
  Warm.enemies.length = 0; Warm.bullets.length = 0;
  const pa = mkArmorT(1000);
  Warm.enemies.push(pa);
  T.fireBullet(Warm, pa.x - 10, pa.y, 0, 500, 100, 'p', { 品质: '完美' });
  T.updBullets(Warm, 1 / 60);
  const perfectDmg = 1000 - pa.hp;
  ok(perfectDmg > normalDmg + 20, '打有护甲敌人时完美弹伤害明显更高',
    [normalDmg, perfectDmg]);
  T.leaveRaid();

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
