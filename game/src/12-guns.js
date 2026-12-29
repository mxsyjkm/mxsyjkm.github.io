/* ===========================================================
   12-guns.js — 武器配件计算
   =========================================================== */

/* 某把枪是否兼容某个配件 */
function attFits(att, gun) {
  if (!att || att.类别 !== '配件' || !gun || gun.类别 !== '武器') return false;
  if (att.通用) return true;
  if (Array.isArray(att.适配) && att.适配.indexOf(gun.id) >= 0) return true;
  if (Array.isArray(att.适配口径) && att.适配口径.indexOf(gun.口径) >= 0) return true;
  return false;
}

function gunModsOfEquipped(slot) {
  if (!Save.data.gunMods || typeof Save.data.gunMods !== 'object') Save.data.gunMods = {};
  if (!Array.isArray(Save.data.gunMods[slot])) Save.data.gunMods[slot] = [];
  return Save.data.gunMods[slot];
}

function gunModsOfItem(it) {
  if (!Array.isArray(it.mods)) it.mods = [];
  return it.mods;
}

/* 把配件属性套到枪上，返回一把“有效属性”的枪（不改原数据） */
function gunWithMods(def, mods) {
  def = def || {};
  const out = Object.assign({}, def || {});
  let spread = 1, rate = 1, dmg = 1, speed = 1, reload = 1, bolt = 1;
  let cap = def && typeof def.弹匣容量 === 'number' ? def.弹匣容量 : 0;
  const list = Array.isArray(mods) ? mods : [];
  for (const id of list) {
    const a = Items[id];
    if (!a || a.类别 !== '配件') continue;
    const p = a.属性 || {};
    if (typeof p.散布 === 'number') spread *= p.散布;
    if (typeof p.射速 === 'number') rate *= p.射速;
    if (typeof p.伤害 === 'number') dmg *= p.伤害;
    if (typeof p.弹速 === 'number') speed *= p.弹速;
    if (typeof p.换弹 === 'number') reload *= p.换弹;
    if (typeof p.拉栓 === 'number') bolt *= p.拉栓;
    if (typeof p.弹匣容量 === 'number') cap += p.弹匣容量;
  }
  if (typeof def.散布 === 'number') out.散布 = def.散布 * spread;
  if (typeof def.射速 === 'number') out.射速 = def.射速 * rate;
  if (typeof def.伤害 === 'number') out.伤害 = def.伤害 * dmg;
  if (typeof def.弹速 === 'number') out.弹速 = def.弹速 * speed;
  if (typeof def.弹匣容量 === 'number') out.弹匣容量 = Math.max(1, Math.round(cap));
  out.换弹时间 = (typeof def.换弹时间 === 'number' ? def.换弹时间 : RELOAD_TIME) * reload;
  if (typeof def.拉栓 === 'number') out.拉栓 = def.拉栓 * bolt;
  out._mods = list.slice();
  return out;
}

function gunStatsForSlot(slot) {
  const id = Save.data.equipped[slot];
  const d = id ? Items[id] : null;
  if (!d) return null;
  return gunWithMods(d, gunModsOfEquipped(slot));
}

/* 图片 / 音效资源（build.js 会把 data/textures 与 data/audio 内嵌成 data URI） */
function itemTexture(def) {
  if (!def || !def.贴图) return null;
  return (DATA.textures && DATA.textures[def.贴图]) || null;
}
function audioSource(name) {
  if (!name) return null;
  return (DATA.audio && DATA.audio[name]) || null;
}

const TexImages = {};
function getTexImage(name) {
  const src = name ? ((DATA.textures && DATA.textures[name]) || null) : null;
  if (!src) return null;
  if (typeof Image === 'undefined') return null;
  let img = TexImages[name];
  if (!img) {
    img = new Image();
    img.src = src;
    TexImages[name] = img;
  }
  return (img.complete && img.naturalWidth) ? img : null;
}
