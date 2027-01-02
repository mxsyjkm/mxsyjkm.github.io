#!/usr/bin/env node
/* ===========================================================
   build.js — 把 data/ + src/ 打包成一个 game.html
   用法：node build.js
   =========================================================== */
const fs = require('fs');
const path = require('path');
const nodeCrypto = require('crypto');

const ROOT = __dirname;
const warns = [];
const errors = [];

function readDirJSON(dir) {
  const p = path.join(ROOT, 'data', dir);
  if (!fs.existsSync(p)) return [];
  return fs.readdirSync(p)
    .filter(f => f.endsWith('.json'))
    .sort()
    .map(f => {
      try { return JSON.parse(fs.readFileSync(path.join(p, f), 'utf8')); }
      catch (e) { errors.push(`data/${dir}/${f} 不是合法 JSON：${e.message}`); return null; }
    })
    .filter(Boolean);
}

const AUDIO_MIME = {
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4',
  '.aac': 'audio/aac', '.flac': 'audio/flac'
};
const IMAGE_MIME = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml'
};
function readAssets(dir, mimes) {
  const p = path.join(ROOT, 'data', dir);
  const out = {};
  if (!fs.existsSync(p)) return out;
  for (const f of fs.readdirSync(p).sort()) {
    const ext = path.extname(f).toLowerCase();
    if (!mimes[ext]) continue;
    const buf = fs.readFileSync(path.join(p, f));
    out[f] = 'data:' + mimes[ext] + ';base64,' + buf.toString('base64');
  }
  return out;
}
const audioAssets = readAssets('audio', AUDIO_MIME);
const textureAssets = readAssets('textures', IMAGE_MIME);

const items = readDirJSON('items');
const enemies = readDirJSON('enemies');
const loot = readDirJSON('loot');
const maps = readDirJSON('maps');
let market = { 出售: [], 回收系数: 0.6 };
try {
  market = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'market.json'), 'utf8'));
} catch (e) { warns.push('没有可用的 data/market.json，黑市为空'); }
let contacts = { 联络人: [] };
try {
  contacts = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'contacts.json'), 'utf8'));
} catch (e) { errors.push('data/contacts.json 读取失败：' + e.message); }
let changelog = { 当前版本: '1.7.0', 日志: [] };
try {
  changelog = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'changelog.json'), 'utf8'));
} catch (e) { errors.push('data/changelog.json 读取失败：' + e.message); }

/* ---------- 校验 ---------- */
const itemIds = new Set();
const BULLET_QUALITIES = new Set(['锈蚀', '普通', '精致', '完美', '燃烧']);
const MAX_LEVEL = 30;
const CONTACT_TASK_TYPES = new Set(['击杀', '撤离', '出勤', '带出价值']);
for (const it of items) {
  if (!it.id) { errors.push(`items 里有一个没有 id 的条目：${it.名称}`); continue; }
  if (itemIds.has(it.id)) errors.push(`物品 id 重复：${it.id}`);
  itemIds.add(it.id);
  if (!Array.isArray(it.尺寸) || it.尺寸.length !== 2) errors.push(`物品 ${it.id} 的 尺寸 必须是 [宽,高]`);
  if (typeof it.价格 !== 'number') warns.push(`物品 ${it.id} 没有数字价格`);
  if (!it.图标) warns.push(`物品 ${it.id} 没有图标（会显示问号）`);
  if (it.类别 === '弹药') {
    if (!it.口径) warns.push(`弹药 ${it.id} 没有 口径`);
    if (typeof it.数量 !== 'number') warns.push(`弹药 ${it.id} 没有 数量`);
    if (it.品质 && !BULLET_QUALITIES.has(it.品质)) {
      warns.push(`弹药 ${it.id} 的 品质「${it.品质}」不在 锈蚀/普通/精致/完美/燃烧 里，会按普通弹处理`);
    }
  }
  if (it.类别 === '武器' && it.弹丸 != null &&
      (!Number.isInteger(it.弹丸) || it.弹丸 < 1 || it.弹丸 > 40)) {
    warns.push(`武器 ${it.id} 的 弹丸 应是 1~40 的整数`);
  }
  if (it.类别 === '医疗' && it.使用时间 != null &&
      !(typeof it.使用时间 === 'number' && it.使用时间 > 0)) {
    warns.push(`医疗 ${it.id} 的 使用时间 应是正数（秒）`);
  }
  if (it.类别 === '武器' && it.后坐力 == null) {
    warns.push(`武器 ${it.id} 没有 后坐力（会按 1 处理）`);
  } else if (it.后坐力 != null && !(typeof it.后坐力 === 'number' && it.后坐力 >= 0)) {
    warns.push(`物品 ${it.id} 的 后坐力 应是非负数`);
  }
  if (it.需求等级 != null &&
      (!Number.isInteger(it.需求等级) || it.需求等级 < 1 || it.需求等级 > MAX_LEVEL)) {
    warns.push(`物品 ${it.id} 的 需求等级 应是 1~${MAX_LEVEL} 的整数`);
  }
}

/* 资源 / 配件 / 钥匙引用校验 */
for (const it of items) {
  if (it.音效 && !audioAssets[it.音效]) warns.push(`物品 ${it.id} 的音效文件不存在：data/audio/${it.音效}`);
  if (it.贴图 && !textureAssets[it.贴图]) warns.push(`物品 ${it.id} 的贴图文件不存在：data/textures/${it.贴图}`);
  if (it.类别 === '配件') {
    if (!it.配件类型) warns.push(`配件 ${it.id} 没有 配件类型（瞄具/枪口/握把/弹匣/枪托/枪机）`);
    if (!it.属性 || typeof it.属性 !== 'object') warns.push(`配件 ${it.id} 没有 属性 对象`);
    if (Array.isArray(it.适配)) {
      for (const gid of it.适配) {
        if (!itemIds.has(gid)) errors.push(`配件 ${it.id} 的 适配 引用了不存在的物品：${gid}`);
      }
    }
  }
}
const enemyIds = new Set(enemies.map(e => e.id));
const lootIds = new Set();
for (const t of loot) {
  if (!t.id) { errors.push(`掉落表里有一个没有 id 的条目：${t.名称}`); continue; }
  if (lootIds.has(t.id)) errors.push(`掉落表 id 重复：${t.id}`);
  lootIds.add(t.id);
  for (const d of (t.掉落 || [])) {
    if (!itemIds.has(d.物品)) errors.push(`掉落表 ${t.id} 引用了不存在的物品：${d.物品}`);
    if (d.数量 && (d.数量.length !== 2 || d.数量[0] > d.数量[1])) warningsPush(`掉落表 ${t.id} 的物品 ${d.物品} 数量区间不对`);
  }
}
function warningsPush(m) { warns.push(m); }
for (const e of enemies) {
  if (!e.id) { errors.push(`敌人里有一个没有 id 的条目：${e.名称}`); continue; }
  if (e.掉落 && !lootIds.has(e.掉落)) {
    errors.push(`敌人 ${e.id} 的 掉落 引用了不存在的掉落表：${e.掉落}`);
  }
  if (e.瞄准时间 != null && !(typeof e.瞄准时间 === 'number' && e.瞄准时间 > 0)) {
    warns.push(`敌人 ${e.id} 的 瞄准时间 应是正数（秒）`);
  }
  if (e.护甲 == null) {
    warns.push(`敌人 ${e.id} 没有 护甲（会按 0 处理）`);
  } else if (!(typeof e.护甲 === 'number' && e.护甲 >= 0 && e.护甲 <= 1)) {
    warns.push(`敌人 ${e.id} 的 护甲 应是 0~1 的减伤比例`);
  }
}
for (const o of (market.出售 || [])) {
  if (!itemIds.has(o.物品)) errors.push(`黑市引用了不存在的物品：${o.物品}`);
}
if (market.类别回收系数 && typeof market.类别回收系数 === 'object') {
  for (const k in market.类别回收系数) {
    const v = market.类别回收系数[k];
    if (!(typeof v === 'number' && v > 0 && v <= 1)) {
      warns.push(`黑市 类别回收系数.${k} 应是 0~1 之间的小数`);
    }
  }
}
/* 联络人 / 更新日志 */
const contactIds = new Set();
for (const c of (contacts.联络人 || [])) {
  if (!c.id) { errors.push('联络人缺少 id'); continue; }
  if (contactIds.has(c.id)) errors.push(`联络人 id 重复：${c.id}`);
  contactIds.add(c.id);
  const taskIds = new Set();
  for (const t of (c.任务 || [])) {
    if (!t.id) { errors.push(`联络人 ${c.id} 有任务缺少 id`); continue; }
    if (taskIds.has(t.id)) errors.push(`联络人 ${c.id} 的任务 id 重复：${t.id}`);
    taskIds.add(t.id);
    if (!CONTACT_TASK_TYPES.has(t.类型)) {
      errors.push(`联络人 ${c.id} 的任务 ${t.id} 类型无效：${t.类型}`);
    }
    if (!(Number.isInteger(t.目标) && t.目标 > 0)) {
      warns.push(`联络人 ${c.id} 的任务 ${t.id} 目标 应是正整数`);
    }
  }
  for (const o of (c.商品 || [])) {
    if (!itemIds.has(o.物品)) errors.push(`联络人 ${c.id} 的商品引用了不存在的物品：${o.物品}`);
    if (typeof o.价格 !== 'number') warns.push(`联络人 ${c.id} 的商品 ${o.物品} 没有数字价格`);
  }
}
if (!changelog || typeof changelog.当前版本 !== 'string' || !changelog.当前版本) {
  warns.push('data/changelog.json 缺少 当前版本');
}

for (const m of maps) {
  if (m.需求等级 != null &&
      (!Number.isInteger(m.需求等级) || m.需求等级 < 1 || m.需求等级 > MAX_LEVEL)) {
    warns.push(`地图 ${m.id} 的 需求等级 应是 1~${MAX_LEVEL} 的整数`);
  }
  if (m.随机生成) {
    if (!Array.isArray(m.尺寸) || m.尺寸.length !== 2) {
      errors.push(`随机地图 ${m.id} 的 尺寸 必须是 [宽,高]`);
    }
    continue;
  }
  const W = m.尺寸[0], H = m.尺寸[1];
  const solid = new Uint8Array(W * H).fill(1);
  const paint = (r, v) => {
    for (let y = r.y; y < r.y + r.h; y++) {
      for (let x = r.x; x < r.x + r.w; x++) {
        if (x >= 0 && y >= 0 && x < W && y < H) solid[y * W + x] = v;
      }
    }
  };
  (m.房间 || []).forEach(r => paint(r, 0));
  (m.走廊 || []).forEach(r => paint(r, 0));
  (m.墙 || []).forEach(r => paint(r, 1));

  /* 锁门：先确认门框在可走地面，再把门格当作墙；连通性校验时又把门当可通行 */
  const locked = new Uint8Array(W * H);
  for (const lk of (m.锁门 || [])) {
    const r = lk.门;
    if (!r || typeof r.x !== 'number' || typeof r.y !== 'number' || !r.w || !r.h) {
      errors.push(`地图 ${m.id} 的锁门 ${lk.id || '?'} 缺少有效的 门 矩形`);
      continue;
    }
    if (!itemIds.has(lk.钥匙)) {
      errors.push(`地图 ${m.id} 的锁门 ${lk.id || '?'} 引用了不存在的钥匙物品：${lk.钥匙}`);
    }
    for (let y = r.y; y < r.y + r.h; y++) {
      for (let x = r.x; x < r.x + r.w; x++) {
        if (x < 0 || y < 0 || x >= W || y >= H) {
          errors.push(`地图 ${m.id} 的锁门 ${lk.id || '?'} 超出地图范围`);
          continue;
        }
        if (solid[y * W + x]) {
          errors.push(`地图 ${m.id} 的锁门 ${lk.id || '?'} 盖住了墙或地图外：(${x},${y})`);
        }
        locked[y * W + x] = 1;
        solid[y * W + x] = 1;
      }
    }
  }

  const at = (p) => (p && p.y >= 0 && p.y < H && p.x >= 0 && p.x < W && !solid[p.y * W + p.x]);
  if (!at(m.出生)) errors.push(`地图 ${m.id} 的出生点不在可走地面：(${m.出生 && m.出生.x},${m.出生 && m.出生.y})`);
  const exList = (Array.isArray(m.撤离点) && m.撤离点.length) ? m.撤离点 : (m.撤离 ? [m.撤离] : []);
  if (!exList.length) errors.push(`地图 ${m.id} 缺少 撤离 / 撤离点`);
  for (const ex of exList) {
    if (!at(ex)) errors.push(`地图 ${m.id} 的撤离点不在可走地面：(${ex && ex.x},${ex && ex.y})`);
  }
  for (const c of (m.箱子 || [])) {
    if (!at(c)) errors.push(`地图 ${m.id} 的箱子 (${c.x},${c.y}) 在墙里`);
    if (!lootIds.has(c.表)) errors.push(`地图 ${m.id} 的箱子引用了不存在的掉落表：${c.表}`);
  }
  for (const e of (m.敌人 || [])) {
    if (!enemyIds.has(e.类型)) errors.push(`地图 ${m.id} 引用了不存在的敌人：${e.类型}`);
  }

  /* 连通性：从出生点洪水填充 */
  if (at(m.出生)) {
    const seen = new Uint8Array(W * H);
    const q = [m.出生.y * W + m.出生.x];
    seen[q[0]] = 1;
    let cnt = 0;
    while (q.length) {
      const cur = q.pop(); cnt++;
      const cx = cur % W, cy = (cur - cx) / W;
      const nb = [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]];
      for (const [nx, ny] of nb) {
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const k = ny * W + nx;
        /* 校验连通性时把锁门当作可通行，否则锁房里的箱子会被误判为走不到 */
        if (seen[k] || (solid[k] && !locked[k])) continue;
        seen[k] = 1;
        q.push(k);
      }
    }
    const okAt = p => p && seen[p.y * W + p.x];
    for (const ex of exList) {
      if (ex && !okAt(ex)) errors.push(`地图 ${m.id}：从出生点走不到撤离点 (${ex.x},${ex.y})`);
    }
    for (const c of (m.箱子 || [])) if (!okAt(c)) errors.push(`地图 ${m.id}：走不到箱子 (${c.x},${c.y})`);
    const floorCount = solid.reduce((a, v) => a + (v ? 0 : 1), 0);
    if (cnt < floorCount * 0.85) {
      warns.push(`地图 ${m.id} 有 ${floorCount - cnt} 格孤立地面（走不到），检查走廊是否接上`);
    }
  }
}

/* 钥匙 -> 锁 的引用也要对得上 */
const lockIds = new Set();
for (const m of maps) for (const lk of (m.锁门 || [])) if (lk.id) lockIds.add(lk.id);
for (const it of items) {
  if (it.开锁 && !lockIds.has(it.开锁)) {
    errors.push(`钥匙 ${it.id} 的 开锁 引用了不存在的锁：${it.开锁}`);
  }
}
for (const m of maps) {
  for (const lk of (m.锁门 || [])) {
    const k = items.find(it => it.id === lk.钥匙);
    if (k && k.开锁 !== lk.id) {
      errors.push(`地图 ${m.id} 的锁门 ${lk.id} 的钥匙 ${k.id} 没有把 开锁 设成 ${lk.id}`);
    }
  }
}

/* 密码文件：优先 game/key.txt，其次上一级目录 key.txt；都没有就生成一个 */
const keyInfo = loadKey();
const keyJSON = JSON.stringify(keyInfo.key).replace(/</g, '\\u003c');

if (warns.length) {
  console.log('\n⚠️  提醒：');
  warns.forEach(w => console.log('   · ' + w));
}
if (errors.length) {
  console.log('\n❌ 数据有问题，先修好再打包：');
  errors.forEach(e => console.log('   · ' + e));
  process.exit(1);
}

/* ---------- 打包 ---------- */
function loadKey() {
  const candidates = [path.join(ROOT, 'key.txt'), path.join(ROOT, '..', 'key.txt')];
  for (const p of candidates) {
    if (!fs.existsSync(p)) continue;
    const k = fs.readFileSync(p, 'utf8').trim();
    if (k) return { key: k, from: p, generated: false };
    warns.push(`密码文件 ${p} 是空的，忽略`);
  }
  const k = nodeCrypto.randomBytes(18).toString('base64').replace(/[^A-Za-z0-9]/g, '').slice(0, 24);
  const p = path.join(ROOT, 'key.txt');
  fs.writeFileSync(p, k + '\n');
  warns.push(`没有找到 key.txt，已在 ${p} 生成随机密码；请妥善保存，修改后要重新打包，旧存档将无法导入`);
  return { key: k, from: p, generated: true };
}
const dataJSON = JSON.stringify({
  items: items, enemies: enemies, loot: loot, maps: maps, market: market,
  contacts: contacts, changelog: changelog,
  audio: audioAssets, textures: textureAssets
});

const srcDir = path.join(ROOT, 'src');
const jsFiles = fs.readdirSync(srcDir).filter(f => f.endsWith('.js')).sort();
const js = jsFiles.map(f => `/* ==== ${f} ==== */\n` + fs.readFileSync(path.join(srcDir, f), 'utf8')).join('\n');
const css = fs.readFileSync(path.join(srcDir, 'style.css'), 'utf8');
const tpl = fs.readFileSync(path.join(ROOT, 'index.template.html'), 'utf8');

if (/<\/script/i.test(js)) errors.push('代码里出现了 </script，会截断页面');

const out = tpl.split('__CSS__').join(css)
  .split('__KEY__').join(keyJSON)
  .split('__DATA__').join(dataJSON)
  .split('__JS__').join(js);
const outPath = process.argv[2] || path.join(ROOT, 'game.html');
fs.writeFileSync(outPath, out);

console.log(`\n✅ 打包完成：${outPath}`);
console.log(`   物品 ${items.length} · 敌人 ${enemies.length} · 掉落表 ${loot.length} · 地图 ${maps.length} · 商品 ${(market.出售 || []).length} · 联络人 ${(contacts.联络人 || []).length}`);
console.log(`   音效 ${Object.keys(audioAssets).length} · 贴图 ${Object.keys(textureAssets).length}`);
console.log(`   存档密码：${keyInfo.from}${keyInfo.generated ? '（新生成）' : ''}`);
console.log(`   文件大小 ${(out.length / 1024).toFixed(1)} KB`);
