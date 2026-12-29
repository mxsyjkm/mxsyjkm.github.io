# 贴图目录

把武器/物品贴图（PNG、JPG、WebP、GIF、SVG）放在这里，例如 `glock17.png`。

然后在对应物品 JSON 里加一行：

```json
"贴图": "glock17.png"
```

再运行 `node build.js`，构建脚本会把 `data/textures/` 下的图片内嵌进 `game.html`。
没有写 `贴图` 字段的物品仍然使用原来的 emoji 图标。

注意：文件名要和 JSON 里的 `贴图` 完全一致（区分大小写）。
