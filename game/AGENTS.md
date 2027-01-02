# 给未来 AI 的接手说明（先读我）

这里是 **「拾荒 · 撤离行动」** —— 单文件网页、2D 俯视角摸金游戏。
这份文件的目的：**让接手的人少读文件也能改对东西**。按下面的索引只打开要改的那一份 / 那一段，不要通读全部 `src/` 和全部 `data/*.json`。

---

## 0. 铁律（改之前先看）

1. **不要读、不要直接改构建产物**：`game.html`（以及任何 `index.html` 之类的打包结果）。改 `src/`、`data/`、`index.template.html` 后，在 `game/` 目录运行 `node build.js` 重新生成。校验不通过时 build 会报错退出，不会写出半成品。
2. **`key.txt` 是存档加密密码**：不要写进文档、日志、聊天或提交记录里；换密码后旧存档将无法导入，需要重新 build。
3. **数据字段、存档字段全部是中文键名**，源码直接引用，**不要重命名**（存档和 build 校验都依赖）。localStorage 键是 `shihuang_save_v1`，也不要改。
4. 所有 `src/*.js` 会按文件名**前缀数字排序后拼进同一个 `<script>`**，共享全局作用域：
   - 没有 `import/export`，别写 ESM；
   - 顶层 `const/let` 名不能和别的文件重名；
   - `'use strict'` 已经写在 `00-core.js` 开头（拼好后作用于整个脚本），不要用未声明变量；
   - 源码里**不能出现字面量 `</script`**（build 会报错）。
5. **存档导出/导入失败时只提示「导出失败 / 导入失败」是刻意设计**（防止细信息反推出密钥），不要改成具体报错。代码里有注释。
6. **不要读整个仓库来理解字段**：第 2 节有完整字段表；确实要看样例时，每类只读 1~3 个代表文件。
7. 本机是手机上的 proot Ubuntu：执行 bash 需 `sandbox_permissions: "danger-full-access"`（见 `~/.dsh/AGENTS.md`）。
8. 当前所有改动都走「改数据 → build → 自测」；**build 之后必须跑 `node test/selftest.js`**（它读的是 `game.html`，不是 `src/`）。

---

## 1. 文件索引（按需读，不要全读）

### 根目录
| 文件 | 内容 | 什么时候需要读 |
|---|---|---|
| `README.md` | 玩法说明 + 面向玩家的数据字段指南 | 需要知道玩法/玩家可见说明时 |
| `ROADMAP.md` | 未来规划（`- [ ]` 待办 / `- [x]` 已完成）+ 已知手感问题 | 挑任务、更新进度时 |
| `AGENTS.md` | 本文件 | 永远先读 |
| `build.js` | 打包 + 数据校验 + 音频/贴图内嵌 + key.txt 处理 | 要改校验规则、资源内嵌、打包流程时 |
| `index.template.html` | 页面骨架：`#shelter #raid(#cv+#hud) #overlay #actionbar #modal #toast`，占位符 `__CSS__ __KEY__ __DATA__ __JS__` | 要改页面结构时 |
| `key.txt` | 存档加密密码（秘密，别外传） | 只需知道它在，不需要读内容 |
| `game.html` | **构建产物**，玩家打开的就是它；由 `build.js` 生成 | 不需要读 |

### `src/`（按文件名顺序打包）
| 文件 | 职责 / 关键入口 | 什么时候读 |
|---|---|---|
| `00-core.js` | 数据注册表（`DATA`/`Items`/`Enemies`/`Loot`/`Maps`/`Market`）、`mkItem/itemSize/itemPrice/sellPrice`、`Save`（存档结构、`normalize` 补字段）、网格序列化 `serGrid/deserInto`、`toast` | 改物品实例结构 / 存档结构 / 价格公式时 |
| `05-save-transfer.js` | 导出导入：JSON→ZIP（deflate/store）→AES-GCM（PBKDF2，密码取 `window.GAME_KEY`）；`SaveTransfer` | 改存档格式/加密时 |
| `06-sfx.js` | WebAudio 枪声：`Sfx.preloadAll/preload/play`、`playGunSound`；由 `DATA.audio`（data URI）加载 | 改音效系统时 |
| `10-grid.js` | `Grid` 占格逻辑、`Grids` 全局容器注册表、`rollLoot` 掉落生成、`EQUIP_SLOTS`/`CAT_TO_SLOTS`、仓库等级 `STASH_LEVELS` | 改背包/仓库/掉落/装备槽逻辑时 |
| `12-guns.js` | `attFits` 配件兼容、`gunWithMods` 配件属性合成（**属性白名单在这**）、`itemTexture/audioSource/preloadTextures` | 改配件系统 / 贴图音效读法时 |
| `15-random-map.js` | `genRandomMapDef(base, seed)` 随机地图生成（房间 / 走廊 / 箱子 / 敌人 / 撤离候选），`mulberry32` 种子随机 | 改随机地图规则时 |
| `20-inventory-ui.js` | `App` 全局界面状态、`gridPanel` 格子渲染、拖拽/双击/选中后点格子移动、`renderActions` 选中操作条、`equipItem/unequip/sellSelected/buyItem/switchGun/syncRaidGun`、`placeItemOrDrop` | 改背包/装备/买卖交互时 |
| `30-raid.js` | **最大文件（1600+ 行）**：`buildWorld` 建图、`startRaid/endRaid/leaveRaid`、`updRaid` 主循环、`updEnemies` AI、`fireBullet/updBullets` 子弹、`explodeAt` 爆炸、手雷、锁门、换弹、HUD、键鼠/触屏输入、全部 Canvas 绘制（`draw*`）；手感常量在文件顶部 | 改战斗/地图运行时/输入/绘制时；**用函数名 grep 定位，只读相关段落** |
| `40-shelter.js` | 避难所界面、地图卡片与缩略图 `mapPreview`、仓库扩建 `upgradeStash`、黑市 `renderMarket` | 改避难所/黑市 UI 时 |
| `45-mod-ui.js` | 改装面板 `openModPanel/installMod/uninstallMod`；**配件类型固定为 瞄具/枪口/握把/弹匣/枪托/枪机 六种** | 改改装 UI 或配件类型时（新类型要同步这里） |
| `46-history-ui.js` | `renderHistory` 战绩历史页面（`App.page === 'history'`），读 `Save.data.history` | 改历史页展示时 |
| `47-settings-ui.js` | `openSettingsPanel/renderSettingsPanel/beginKeyCapture` 设置面板：音量、画质、特效、摇杆、键位、重置存档 | 改设置项时（新设置项要同步 `00-core.js` 的 `DEFAULT_SETTINGS/normalizeSettings`） |
| `48-progression-ui.js` | 联络人页 `renderContacts`、等级面板 `openLevelPanel`、更新日志 `openChangelogPanel`、`closeInfoPanel` | 改联络人/等级/日志展示时 |
| `50-main.js` | `initGrids`、`refresh()`（统一重画+存盘）、`syncAndSave`、`boot` 启动 | 改全局刷新/启动流程时 |
| `style.css` | 样式（模板里内嵌） | 改外观时 |

### `data/`（**改内容只动这里**）
| 路径 | 内容 | 当前规模（写这份文档时） |
|---|---|---|
| `data/items/*.json` | 每个文件一件物品，id 全局唯一 | 85 件（含 4 把霰弹枪、20 个品质弹种、3 件头盔 / 夜视装备） |
| `data/enemies/*.json` | 敌人类型 | 5 种（scav / soldier / heavy / boss / sniper） |
| `data/loot/*.json` | 箱子的掉落表 | 7 张 |
| `data/maps/*.json` | 关卡（房间+走廊+墙矩形拼）；含 1 张 `随机生成` 的 random 地图 | 7 张（含夜战图 night_hospital） |
| `data/market.json` | 黑市：`出售` 列表 + `回收系数` + `类别回收系数` | — |
| `data/contacts.json` | 联络人：任务、好感门槛、专属商品 | 改联络人/任务/完美弹售价时 |
| `data/changelog.json` | 当前版本 + 更新日志条目 | 发新版本或改更新日志时 |
| `data/audio/` | 音效文件，构建时内嵌 | 目前只有 `glock17.mp3` |
| `data/textures/` | 贴图文件，构建时内嵌 | 目前只有 `README.md`，**没有图片**（都走 emoji 回退） |

### `test/`
- `test/selftest.js`：在 Node `vm` 里模拟 DOM/localStorage/WebAudio 跑 `game.html` 里的脚本，断言核心流程。**入口先 `node build.js`**；新增函数若要在测试里用，需要加到 selftest.js 里 `globalThis.T = {...}` 的导出列表。

---

## 2. 数据字段速查

### 物品（`data/items/*.json`）
公共字段：`id`（唯一）、`名称`、`类别`、`尺寸:[宽,高]`（格）、`价格`、`图标`（emoji）、`颜色`（#hex）、`描述`（可选）。

| 类别 | 专有字段 |
|---|---|
| 武器 | `伤害`（单颗弹丸伤害）、`射速`（发/分）、`弹速`、`散布`（弧度）、`口径`、`弹匣容量`、`后坐力`（每发累积角度，度）；可选 `弹丸`（每次开火的弹丸数，默认 1，霰弹枪 8~9）、`换弹时间`（秒）、`拉栓`（秒/发，栓动枪）、`子弹寿命`（秒）、`爆炸半径`、`爆炸伤害`、`音效`（文件名）、`贴图`（文件名） |
| 弹药 | `口径`、`数量`（每盒发数；实例的 `n` 是剩余发数，按比例折价）；可选 `品质`：`锈蚀/普通/精致/完美/燃烧`（默认普通；伤害/弹速/散布倍率见 `12-guns.js` 的 `BULLET_TYPES`，燃烧弹命中附加灼烧） |
| 医疗 | `治疗`（回复量）；可选 `使用时间`（秒，读条时长，默认 1 秒） |
| 道具 | `爆炸伤害`、`爆炸半径`、`引信`（秒）、`投掷距离`、`投掷速度`（手雷类，不占武器栏） |
| 背包 / 弹药袋 / 保险箱 | `容量:[宽,高]` |
| 护甲 / 头盔 | `减伤`（0~1）；头盔可选 `夜视:true`（夜战地图里恢复视野） |
| 配件 | `配件类型`（六种之一）、`属性`（对象，见下）、`适配:[枪id]`、`适配口径:[口径]`、`通用:true` 三选一 |
| 其他可选 | `需求等级`（1~30）：低于等级时不能购买/装备（现在 `safe_large` 是 6） |
| 钥匙 | `开锁`（必须等于某张地图的锁门 `id`）、`耐久`（使用次数；实例的 `u` 是剩余次数） |
| 变卖物 | 无专有字段（纯卖钱） |

配件 `属性` 支持：`散布 / 射速 / 伤害 / 弹速 / 换弹 / 拉栓 / 后坐力` 为**倍率**，`弹匣容量` 为**加数**（见 `12-guns.js` 的 `gunWithMods`，新增属性要同步改这里）。
同一 `配件类型` 每把枪只能装一个（按类型判断，不是按 id）。

### 敌人（`data/enemies/*.json`）
`id`、`名称`、`血量`、`速度`、`伤害`、`攻击距离`、`攻击间隔`（秒）、`远程`(bool)、`视野`、`弹速`、`体型`（半径像素）、`颜色`、`掉落`（掉落表 id）、`奖励箱尺寸:[宽,高]`、`护甲`（0~1 减伤比例；5 种敌人都有）、可选 `追踪`（弧度/秒，仅远程子弹追踪玩家）、可选 `瞄准时间`（秒：远程敌人先站定画红色虚线瞄准，读完条且视线无遮挡才开火；狙击手用）。

### 掉落表（`data/loot/*.json`）
`id`、`名称`、`尺寸:[宽,高]`（箱子格子）、`掉落:[{物品, 几率(0~1), 数量:[min,max]}]`。

### 地图（`data/maps/*.json`）
`id`、`名称`、`难度`、`提示`、`瓦片`（像素/格，默认 40）、`尺寸:[W,H]`、`底色`、`墙色`、`时长`（秒）、`出生:{x,y}`、`撤离:{x,y,半径(格)}`（兼容保留）；`撤离点:[{x,y,半径}]`（多个候选，开局随机启用一个；有这个就用它）、`房间:[{x,y,w,h}]`、`走廊:[...]`、`墙:[...]`、`箱子:[{x,y,表}]`、`敌人:[{类型,数量}]`、`锁门:[{id,名称,门:{x,y,w,h},钥匙:物品id}]`、可选 `需求等级`（1~30；Boss 图 5、随机图 6）、可选 `夜间:true`（夜战：强制隐藏小地图，无夜视仪只显示角色周围一小圈）。
`随机生成:true` 的地图（目前是 `random`）不写房间数据，由 `15-random-map.js` 在开局时现场生成完整定义，可带 `生成:{房间数:[min,max],敌人:[min,max]}`；`build.js` 对这类地图只校验 `尺寸`。
**坐标单位是格**；房间/走廊/墙/门是格矩形，出生/撤离/箱子取所在格的中心；`墙` 在房间/走廊之后覆盖。锁门格先被封死，开门时清空。

### 黑市（`data/market.json`）
`{ 名称, 回收系数(默认 0.62), 类别回收系数:{武器:0.38}, 出售:[{物品, 价格}] }`。
只有 `出售` 里的东西才出现在黑市。卖出价 = `itemPrice * 类别回收系数[类别]`（没配就用 `回收系数`，至少 1）；弹药按 `n`、钥匙按 `u` 折价；枪上的配件价计入枪价。完美弹不在黑市，只在 `data/contacts.json`。

### 联络人（`data/contacts.json`）
`{ 联络人:[{id, 名称, 称号, 图标, 介绍, 任务:[{id, 名称, 类型, 目标, 好感, 奖励}], 商品:[{物品, 价格, 好感}]}] }`。
任务 `类型` 只能是 `击杀 / 撤离 / 出勤 / 带出价值`，在 `endRaid` 结算时累计；`好感` 是完成后领取的好感点数，`商品.好感` 是购买门槛。完美弹只能从这里买到。

### 更新日志（`data/changelog.json`）
`{ 当前版本, 日志:[{版本, 标题, 内容:[...]}] }`。`当前版本` 会显示在顶栏和避难所版本横幅；点横幅打开全部日志。发版时只改数据和下方 `记录` 即可，不用改代码。

### 音频 / 贴图
- 放进 `data/audio/`、`data/textures/`，物品里写 `音效` / `贴图`（文件名严格一致、区分大小写），build 转 base64 内嵌进 `game.html`。
- 没配或找不到时自动回退：音效不播，贴图用 emoji / 代码画。
- 内嵌会直接增大 `game.html`（现在 180KB+），音频/图片要控制大小。

---

## 3. 关键机制与不变量（改前先确认）

- **存档结构**（`Save.data`，`00-core.js` 的 `fresh()`）：
  `v, money(12000), level(1), exp(0), contacts{联络人id:{favor, tasks{任务id:{progress,done,claimed}}}}, stats{raids,kills,extracts,deaths}, equipped{gun,gun2,armor,helmet,bag,pouch,safe}, activeGun, mags{枪id:弹匣余量}, magQ{枪id:[每发品质]}, gunMods{gun:[配件id], gun2:[...]}, stashLevel, stash[], bag[], pouch[], safe[], history[{时间,地图,结果,击杀,用时,价值,件数}], settings{音量,画质,粒子,暗角,小地图,摇杆半径,摇杆死区,震动,键位{上,下,左,右,换弹,背包,交互,开门,手雷,治疗,主武器,副武器,转移,关闭}}`。
  加/改字段要同时改 `fresh()` 和 `normalize()`（旧存档/导入存档靠它补默认值）。`contacts` 在 `normalize()` 里会按 `ContactDefs` 补齐任务状态。
- **格子物品实例**：`{uid,id,rot,x,y,n?,u?,mods?}`；尺寸始终来自数据文件；**序列化只存 `id/rot/x/y/n/u/mods`**。要新增持久化状态，需同步改 `mkItem/cloneItem/serGrid/deserInto`（必要时 `itemPrice`）。
- **选中点格子移动**：`App.selected` 记录选中物品后，`onGridClick` 把点击坐标换算成 `.gp-body` 的格坐标，交给 `tryMoveSelectedToCell(grid,cx,cy)`；同容器用 `fits(it,x,y,it)` 忽略自己，跨容器先确认目标能放下再移除并放入，成功后清空选中。拖拽、双击和底部按钮逻辑保持不变。
- **装备槽**：`gun/gun2`（双枪位）、`armor/helmet/bag/pouch/safe`。`装备` 时若旧装备没地方放会**回滚**（`equipItem/unequip`），改这块要保持先校验再改、物品不凭空消失。
- **弹药**：换弹按 `弹药袋 → 背包 → 保险箱` 顺序取同口径子弹；盒里 `n` 扣完移除；弹匣余量按**枪 id** 存 `Save.data.mags`，每一发品质按**枪 id** 存 `Save.data.magQ`；局内武器运行时状态在 `Raid.world.gun/mag/magCap/cal/reloadTime`（含配件，由 `syncRaidGun` 生成）。弹匣里每一发的品质记在 `Raid.world.magQ`（数组，开火 `shift` 取出一发；`finishReload` 按弹药 `品质` 追加）；切枪、结束行动与装备变更由 `saveRaidGunMag()` / `syncRaidGun()` 写回存档，重新进图从 `Save.data.magQ` 恢复，跨局保留。
- **头盔 / 夜视**：头盔是独立装备槽，`playerDamageReduction()` 把护甲和头盔的 `减伤` 按乘法叠加（总减伤上限 0.9），`damagePlayer` 统一用它。头盔 `夜视:true` 时 `hasNightVision()` 为真；地图 `夜间:true` 时 `shouldShowMinimap(w)` 强制为假，`drawNightOverlay` 在没有夜视仪时只留角色周围一小圈可见，有夜视仪则整屏可见并带绿色夜视色调。夜战图不显示小地图与设置无关。
- **弹种**：`12-guns.js` 的 `BULLET_TYPES` 定义 锈蚀/普通/精致/完美/燃烧 的 `伤害/弹速/散布/穿甲` 倍率，燃烧弹有 `灼烧/灼烧时间`；`fireBullet` 的 `opts.品质` 写入 `b.q/b.pen/b.burn`，`updBullets` 命中时按 `enemyArmorFactor(e, b.pen)` 减伤并给敌人挂 `e.burn/e.burnDps`，`updEnemies` 每帧扣血（灼烧不吃护甲）。新增弹种要同步 `BULLET_TYPES` 与 `build.js` 的 `BULLET_QUALITIES`。
- **霰弹枪**：武器 `弹丸` 是每次开火的弹丸数（默认 1）；`updRaid` 开火时按 `弹丸` 循环 `fireBullet`，每颗单独算散布；`伤害` 是**单颗**弹丸伤害。
- **随机撤离**：`buildWorld` 从 `def.撤离点` 里随机取一个作为 `w.extract`（没有就回退 `def.撤离`），全部候选存 `w.extractCandidates`；HUD 方向 / 小地图跟 `w.extract`。
- **随机地图**：`startRaid` 发现 `Maps[id].随机生成` 时调用 `genRandomMapDef(base)` 现场生成定义再 `buildWorld`；`15-random-map.js` 保证房间连通，撤离候选是离出生最远的 3 个房间中心，随机地图目前**不带锁门**（避免和固定钥匙的 `开锁` 校验冲突）。
- **狙击手 AI**：远程敌人带 `瞄准时间` 时，进入射程且视线通畅就置 `e.aiming`，瞄准期间站定、慢速跟踪玩家并画红色虚线（`drawEnemy` 用 `lineClear`），读条结束才开一枪；被打断或脱战清 `e.aiming`。`lineClear(w,x1,y1,x2,y2)` 是视线检测。
- **医疗读条**：`healBest()` 用 `findBestMed()` 挑回血溢出最少的医疗物品，再调 `startHeal` 写入 `w.healing{grid,it,def,time,total}`；`updRaid` 里移动会 `cancelHeal`（不消耗），读条结束 `finishHeal` 才回血并移除物品；读条期间不能开火、换弹；`damagePlayer` 会打断；打开面板 `pauseForPanel` 也会取消。物品 `使用时间` 缺省 1 秒。
- **战绩历史**：`endRaid(kind)` 在撤离/阵亡/超时/放弃（`abandon`）时调用 `pushHistory`（`00-core.js`，最多 30 条），存 `Save.data.history`；避难所「历史」页（`46-history-ui.js`）只读展示，可清空。
- **设置 / 键位**：`DEFAULT_SETTINGS/normalizeSettings/Settings()/actionKey/keyToAction` 在 `00-core.js`；设置面板在 `47-settings-ui.js`（`#modal` 复用）。画质影响 `resizeCanvas` 的像素比上限和 `addFx` 粒子数，粒子/暗角/小地图开关在绘制处直接读 `Settings()`，音量在 `Sfx.play` 乘主音量，摇杆半径/死区在 `setupCanvas` 的触屏输入与 `drawSticks` 里读，移动键在 `keyMove` 读 `键位.上/下/左/右`，方向键始终可用。
- **配件**：已装备枪的配件存 `Save.data.gunMods[gun|gun2]`；格子里的枪存 `item.mods`；`gunWithMods` 不改原数据；同类型只能装一个；卸下时放不下就提示且不拆。新属性 `后坐力` 是倍率（`12-guns.js` 白名单要同步）。
- **等级**：`expNeed(level)=80+(level-1)*30`（Lv.30 满级）；`addLevelExp(n)` 只负责加经验/升级，返回升级前后的等级和解锁项；经验在 `endRaid` 由 `raidExpGain` 结算（出勤 +10、击杀每人 +5、撤离 +25、带回价值每 ¥400 +1，单局封顶 +150）。地图和物品的 `需求等级` 用 `mapRequireLevel/itemRequireLevel` 读：地图在 `startRaid` 和卡片上拦截，物品在 `buyItem/equipItem` 和黑市行上拦截。
- **联络人**：`ContactDefs/Contacts` 来自 `DATA.contacts`；`contactState(id)` 补齐 `favor/tasks`；`advanceContacts(summary)` 在 `endRaid` 按四类任务累计；`claimContactTask` 领好感+赏金；`buyContactOffer` 校验好感后走 `buyItem`。完美弹不在黑市 `出售` 里，别又加回去。
- **后坐力**：`w.recoil` 每发加 `gun.后坐力`（`w.gun` 已含配件倍率），上限 `RECOIL_MAX=8`，停火每秒减 `RECOIL_DECAY=7`；射击时额外散布 = `w.recoil * RECOIL_SPREAD`（度转弧度）；`w.shake` 用于绘制时镜头抖动。`buildWorld` 重置，`syncRaidGun` 不用单独存。
- **敌人护甲**：`spawnEnemies` 把 `def.护甲` 放进 `e.armor/e.maxArmor`；`enemyArmorFactor(e, pen)` 计算减伤（下限 0.05），玩家子弹命中时用 `b.pen`（来自 `BULLET_TYPES.穿甲`），爆炸用 0.35 穿甲，灼烧无视护甲；`drawEnemy` 用蓝圈提示有护甲。**不要**把玩家护甲的 `减伤` 和敌人 `护甲` 混用。

- **武器回收**：`sellPrice(it)` 按 `categorySellRate(类别)`，`Market.类别回收系数` 现在把武器压到 0.38；改回收价优先改 `data/market.json`，不要直接改 `itemPrice`。
- **锁门/钥匙**：`findKeyFor` 接受 `物品.开锁 === 锁门.id` 或 `物品.id === 锁门.钥匙`；开门清 `u`，`u<=0` 移除，并重建小地图。build 会强制校验「地图锁门.钥匙」和「物品.开锁」互相对得上，以及门框不压在墙上。
- **死亡代价**：`endRaid('dead'|'timeout')` 清空 `Grids.bag` 和 `Grids.pouch`，`stash` 与 `safe` 保留；撤离成功全保留。敌人死亡在当前位置生成奖励箱（`def.掉落`，尺寸 `def.奖励箱尺寸`）。
- **爆炸**：`explodeAt` **只伤害敌人**（玩家自己不吃爆炸伤害），距离衰减下限 0.4；RPG 子弹撞墙/超时/命中都会触发。
- **追踪弹**只用于敌方远程子弹（追踪玩家），转向速率是 `def.追踪` 弧度/秒。
- **敌人 AI** 目前只有视觉（没有听觉）：视野内 `alert`，直线靠近并带一点侧移，远程停在 `攻击距离*0.55`，近战停在 `*0.75`；超出 `视野*1.7` 脱战；脱战时随机游走。
- **地面物品**：刚丢下 `armed=false`，需远离超过 `PICKUP_RANGE*2`（84px）才启用自动拾取（防止丢下就捡回）。
- **手感常量**（`30-raid.js` 顶部）：`PLAYER_SPEED=172`、`PICK_RANGE=82`、`EXTRACT_TIME=3`、`RELOAD_TIME=1.6`、`PICKUP_RANGE=42`、`MINI_W=104`；摇杆半径/开火死区改为读设置 `键位` 同级的 `settings.摇杆半径 / 摇杆死区`（默认 54 / 18）。
- **输入**：鼠标=指向瞄准、左键开火；触屏=左半屏移动摇杆、右半屏瞄准并自动开火；键盘默认 `WASD/方向`、`R` 换弹、`Tab` 背包、`E` 搜箱/开门、`F` 开门、`G` 手雷、`H` 治疗、`1/2` 切枪、`Esc` 关面板；避难所里 `C` 把选中的仓库 / 背包物品挪到另一边（`setupInventoryKeys()`，在 `boot` 里挂监听，行动中/非首页/弹窗打开时不触发）；所有键位可在设置里改（`keyToAction` 统一分发）。
- **HUD**：`buildHud` 底部结构为 `.hud-bottom`（左 `.quickrow`：道具 `#btnnade` / 回血 `#btnheal`；右 `.weaprow`：`#chip1`/`#chip2`/`#btnreload`）+ `.hud-tools`（背包/放弃）；只有按钮本身 `pointer-events:auto`，`.hud-ctx` / `.hud-tools` / `.hud-bottom` 等整行容器必须 `pointer-events:none`，否则会拦截同水平线的左半屏摇杆触摸。
- **界面状态**：`App`（`screen/page/selected/mapSel`）在 `20-inventory-ui.js` 顶部；任何改动后调 `refresh()`（`50-main.js`，重画当前界面 + `syncAndSave`）；打开箱子/背包装备面板时 `Raid.paused = true`、`#overlay` 显示。
- **存档导出/导入**只能在避难所（`importBytes` 里检查 `Raid.world`），并且 ZIP 里固定是 `save.json`。
- **校验时机**：`build.js` 在错误（errors）时退出、只警告（warns）时继续。校验项见第 5 节。

---

## 4. 常见任务的最小改动路径

- **加/改物品**：`data/items/xxx.json`。想买到 → `data/market.json` 加 `出售`。想掉落 → 加到某张 `data/loot/*.json`。一般不用改代码。
- **加枪**：新口径要配套一件 `类别:"弹药"` 的同口径物品；市场里挂枪和弹；可选 `音效` / `贴图`；需要产出就加进掉落表。
- **加弹种**：新建 `类别:"弹药"` 物品并写同口径与 `品质`（`锈蚀/普通/精致/完美/燃烧`）；想调倍率改 `12-guns.js` 的 `BULLET_TYPES`；不要给同一口径改不同名字绕开 `品质`，换弹按口径匹配、按品质记录。
- **加地图**：基础图照 `data/maps/factory.json`；撤离候选写 `撤离点` 数组（`build.js` 会逐个校验可达）；`撤离` 字段可保留做兼容。随机图写 `"随机生成": true`（参考 `random.json`），房间/箱子/敌人/撤离候选由 `15-random-map.js` 生成。
- **加配件**：只能是六种 `配件类型` 之一（新类型要改 `45-mod-ui.js` 的 `types`）；`属性` 只用白名单字段；用 `适配`/`适配口径`/`通用` 声明兼容。
- **加敌人**：`data/enemies/xxx.json`，再在目标地图的 `敌人` 里加 `{类型,数量}`；`掉落` 必须指向存在的掉落表。
- **改手感/数值**：优先改 JSON；代码常量位置见第 3 节。
- **加新机制/字段**：数据 JSON（如需校验同步加进 `build.js`）→ 代码读取处 → 存档 `fresh/normalize` → `test/selftest.js` 加断言（需要导出新函数就加到 `T` 里）→ `node build.js && node test/selftest.js`。
- **加音效/贴图**：文件放 `data/audio|textures/`，物品 JSON 写文件名；注意构建体积。
- **完成 `ROADMAP.md` 的条目**：把对应 `- [ ]` 改成 `- [x]`；面向玩家的变化同步更新 `README.md`。
- **加联络人 / 任务 / 完美弹商品**：改 `data/contacts.json`；任务类型只能是 击杀/撤离/出勤/带出价值，商品物品和价格会被 build 校验。要新增任务类型，要同步 `00-core.js` 的 `advanceContacts`、`build.js` 的 `CONTACT_TASK_TYPES` 和 `endRaid` 里的 summary。
- **改等级 / 解锁**：经验曲线在 `00-core.js` 的 `expNeed`；解锁门槛完全由数据的 `需求等级` 驱动（地图/物品），不用在代码里写死。
- **改后坐力 / 护甲**：后坐力改武器或配件的 JSON；护甲改 `data/enemies/*.json`，穿甲在 `12-guns.js` 的 `BULLET_TYPES`；改完跑 build + 自测。
- **发新版本 / 写更新日志**：改 `data/changelog.json` 的 `当前版本` 与 `日志`，顶栏和横幅会自动跟着显示；同步更新 `README.md`/`ROADMAP.md` 的版本说明。

---

## 5. 构建 / 自测 / 运行

```bash
cd /root/workspace/game

node build.js           # 校验数据并生成 game.html（校验失败会列出原因并退出）
node test/selftest.js   # 从刚生成的 game.html 抽取脚本，在 Node 桩环境里跑断言
python3 -m http.server 8099   # 然后浏览器打开 http://127.0.0.1:8099/game.html
```

**`build.js` 会校验**：JSON 合法性；物品 id 不重复、`尺寸` 是 `[宽,高]`、价格/图标的警告；弹药 `口径/数量`、`品质` 是否在白名单，武器 `弹丸` 是否 1~40 整数，医疗 `使用时间`、敌人 `瞄准时间` 是否正数（这些是警告）；配件 `适配` 引用的物品存在；掉落表引用的物品存在且数量区间合法；敌人 `掉落` 表存在；黑市引用的物品存在；地图的出生点/撤离点/箱子不在墙里、引用的掉落表/敌人存在、从出生点洪水填充能走到**每个**撤离候选点和每个箱子（锁门算可通行）、孤立地面警告、锁门矩形有效且不压墙、钥匙 `开锁` 与锁门 `id` 双向对得上；`随机生成` 的地图只校验 `尺寸`；源码不得含 `</script`。
**`test/selftest.js`**：断言启动/存档、格子、搜刮、装备、弹药与换弹、锁门、手雷/RPG 爆炸、存档导出导入、黑市、音效播放路径、霰弹枪多弹丸、弹种品质/灼烧、医疗读条、狙击手瞄准、随机地图/随机撤离、历史记录、设置与键位，以及 1.6.0 新增的更新日志、联络人/好感/完美弹价格、等级与 Boss/大型保险箱门槛、武器回收价、后坐力、敌人护甲/穿甲；1.7.0 又补了弹匣品质跨局保存、头盔 / 夜视仪、夜战隐藏小地图与夜视遮罩、移动端按钮行不拦截摇杆触摸、选中物品点格子移动的断言。写这份文档时全部断言通过；每次改完必须重新跑一次。

---

## 6. 不要做的事

- 不要直接编辑 `game.html` / 不要把 `game.html` 当作源码阅读（要看逻辑就按文件索引去 `src/` 或 `data/`）。
- 不要把 `key.txt` 内容写到任何文档/日志/测试里。
- 不要把「导出失败 / 导入失败」改成详细报错（见 `05-save-transfer.js` 注释）。
- 不要重命名中文数据键 / 存档键 / `EQUIP_SLOTS` 的槽位；不要改动 `SAVE_KEY`。
- 不要引入模块系统（`import/export`）、构建工具或外网依赖（游戏要能离线双击打开）。
- 不要往 `src/` 里加 `</script` 字面量。
- 不要一次性把 `data/items/*.json` 全读一遍来"了解结构"——第 2 节够了；需要样例时每类读 1~3 个。
- 不要擅自大改玩法方向：先对齐 `ROADMAP.md` 与 `README.md` 的既有约定。

## 7. 现状速记 / 已知缺口

- 当前版本 **1.7.0**，版本号/更新日志唯一入口是 `data/changelog.json`。
- 音效：只接了 `glock17.mp3`（格洛克开火声），其它枪/脚步/搜箱/撤离提示尚未接入（敌人开火目前也无声）。
- 贴图：`data/textures/` 还没有图片，全部走 emoji 回退。
- 敌人没有听觉，枪声不会吸引敌人；除夜战地图外无天气/时段；黑市价格浮动、技能树、交物类委托未做（都在 `ROADMAP.md`）。
- 现有 7 张地图：factory（普通）、factory_boss（Boss 挑战，Lv.5）、mall（困难）、bunker（困难）、port（极难）、random（随机区域，每局生成，Lv.6）、night_hospital（午夜医院，夜战：强制关闭小地图，需夜视仪看清）。
- 1.7.0 已完成：头盔槽（战术头盔 / 重型头盔 / 夜视仪）、夜战地图「午夜医院」、弹匣品质按枪跨局保存、移动端 HUD 空白行不再拦截摇杆、资源加载重构方案写进 ROADMAP；资源本身仍是 build 内嵌，暂未改动加载方式。
- `ROADMAP.md` 的「已知的手感问题」等玩家反馈，别擅自改相关数值当"修复"。
- 当前 `node build.js` 与 `node test/selftest.js` 应全部通过。`game2.html` 如果保留，也要在 build 后用 `node build.js game2.html` 同步一份。
