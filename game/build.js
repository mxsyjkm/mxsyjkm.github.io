#!/usr/bin/env node
/* ===========================================================
   build.js — 把 data/ + src/ 打包成一个 game.html
   用法：node build.js
   =========================================================== */
const fs = require('fs');
const path = require('path');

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

const items = readDirJSON('items');
const enemies = readDirJSON('enemies');
const loot = readDirJSON('loot');
const maps = readDirJSON('maps');
let market = { 出售: [], 回收系数: 0.6 };
try {
  market = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'market.json'), 'utf8'));
} catch (e) { warns.push('没有可用的 data/market.json，黑市为空'); }

/* ---------- 校验 ---------- */
const itemIds = new Set();
for (const it of items) {
  if (!it.id) { errors.push(`items 里有一个没有 id 的条目：${it.名称}`); continue; }
  if (itemIds.has(it.id)) errors.push(`物品 id 重复：${it.id}`);
  itemIds.add(it.id);
  if (!Array.isArray(it.尺寸) || it.尺寸.length !== 2) errors.push(`物品 ${it.id} 的 尺寸 必须是 [宽,高]`);
  if (typeof it.价格 !== 'number') warns.push(`物品 ${it.id} 没有数字价格`);
  if (!it.图标) warns.push(`物品 ${it.id} 没有图标（会显示问号）`);
}
const enemyIds = new Set(enemies.map(e => e.id));
for (const t of loot) {
  for (const d of (t.掉落 || [])) {
    if (!itemIds.has(d.物品)) errors.push(`掉落表 ${t.id} 引用了不存在的物品：${d.物品}`);
    if (d.数量 && (d.数量.length !== 2 || d.数量[0] > d.数量[1])) warningsPush(`掉落表 ${t.id} 的物品 ${d.物品} 数量区间不对`);
  }
}
function warningsPush(m) { warns.push(m); }
const lootIds = new Set(loot.map(t => t.id));
for (const o of (market.出售 || [])) {
  if (!itemIds.has(o.物品)) errors.push(`黑市引用了不存在的物品：${o.物品}`);
}

for (const m of maps) {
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

  const at = (p) => (p && p.y >= 0 && p.y < H && p.x >= 0 && p.x < W && !solid[p.y * W + p.x]);
  if (!at(m.出生)) errors.push(`地图 ${m.id} 的出生点不在可走地面：(${m.出生 && m.出生.x},${m.出生 && m.出生.y})`);
  if (!at(m.撤离)) errors.push(`地图 ${m.id} 的撤离点不在可走地面：(${m.撤离 && m.撤离.x},${m.撤离 && m.撤离.y})`);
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
        if (seen[k] || solid[k]) continue;
        seen[k] = 1;
        q.push(k);
      }
    }
    const okAt = p => p && seen[p.y * W + p.x];
    if (m.撤离 && !okAt(m.撤离)) errors.push(`地图 ${m.id}：从出生点走不到撤离点`);
    for (const c of (m.箱子 || [])) if (!okAt(c)) errors.push(`地图 ${m.id}：走不到箱子 (${c.x},${c.y})`);
    const floorCount = solid.reduce((a, v) => a + (v ? 0 : 1), 0);
    if (cnt < floorCount * 0.85) {
      warns.push(`地图 ${m.id} 有 ${floorCount - cnt} 格孤立地面（走不到），检查走廊是否接上`);
    }
  }
}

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
const dataJSON = JSON.stringify({
  items: items, enemies: enemies, loot: loot, maps: maps, market: market
});

const srcDir = path.join(ROOT, 'src');
const jsFiles = fs.readdirSync(srcDir).filter(f => f.endsWith('.js')).sort();
const js = jsFiles.map(f => `/* ==== ${f} ==== */\n` + fs.readFileSync(path.join(srcDir, f), 'utf8')).join('\n');
const css = fs.readFileSync(path.join(srcDir, 'style.css'), 'utf8');
const tpl = fs.readFileSync(path.join(ROOT, 'index.template.html'), 'utf8');

if (/<\/script/i.test(js)) errors.push('代码里出现了 </script，会截断页面');

const out = tpl.split('__CSS__').join(css).split('__DATA__').join(dataJSON).split('__JS__').join(js);
const outPath = process.argv[2] || path.join(ROOT, 'game.html');
fs.writeFileSync(outPath, out);

console.log(`\n✅ 打包完成：${outPath}`);
console.log(`   物品 ${items.length} · 敌人 ${enemies.length} · 掉落表 ${loot.length} · 地图 ${maps.length} · 商品 ${(market.出售 || []).length}`);
console.log(`   文件大小 ${(out.length / 1024).toFixed(1)} KB`);
