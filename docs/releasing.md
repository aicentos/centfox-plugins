# 发布指南

每插件**独立版本、独立 tag、独立发布**：改一个插件不需要发整个客户端，
也不需要动其他插件。

## 版本规则

- 语义化版本；`plugin.json` / `package.json` / `ability.json` 三处同步，
  CHANGELOG 写 `## [x.y.z] - YYYY-MM-DD` 段（发布说明取自该段）。
- tag 格式：`<plugin-id>-v<version>`，如 `model3d-viewer-v0.1.0`。
- `pluginApiVersion` 声明 SDK 兼容范围；用到新清单字段时按主仓库手册推进。

## 发布流程

本地准备（校验 + 测试 + 构建 + 生成 catalog + 暂存制品）：

```bash
bun run release:prepare model3d-viewer
git add catalog.json releases/ plugins/model3d-viewer
git commit -m "release(model3d-viewer): v0.1.0"
```

触发发布（二选一）：

```bash
# A. 推 tag
git tag model3d-viewer-v0.1.0
git push origin main model3d-viewer-v0.1.0

# B. GitHub Actions 手动触发 release-plugin workflow，填 plugin id
#    （版本取 plugin.json，tag 不存在时自动创建）
```

`.github/workflows/release-plugin.yml` 自动完成：

1. 解析插件 id 与版本，校验与 `plugin.json` 一致；
2. checkout 主仓库构建 SDK，bootstrap 本仓库；
3. validate + typecheck + 单测 + 构建 `.centfoxpkg`，校验包内容；
4. 计算 SHA-256，生成 `.sha256` 校验文件；
5. 暂存制品到 `releases/<id>/`，以 `--release` 模式重新生成 `catalog.json`
   （标记该版本 `released`、写发布日期、保留历史版本）；
6. 创建 GitHub Release（tag、制品、校验文件、CHANGELOG 发布说明）；
7. 把 `catalog.json` + `releases/` 回写提交到 `main`（`[skip ci]`）。

任一步失败 workflow 直接红，不做 continue-on-error 掩盖。

## 为什么制品要提交进仓库

`releases/<id>/<id>-<version>.centfoxpkg` 提交到 `main` 后，jsDelivr、
raw.githubusercontent 与 GitHub Contents API（`download.githubApi`）都能
直接 serve，客户端多源下载才成立；GitHub Release 是兜底源。代价是仓库随历史版本增长——体积成为问题时再迁 R2/CDN 并改
catalog 的 download URL，客户端只认 catalog，不认死地址。

## 更新与回滚

- 客户端查 `catalog.json` 的 `latest.version` 判断更新，下载后校验
  `sha256` 再安装；校验不过换下一个源，仍不过则放弃本次更新。
- `versions[]` 保留全部历史版本（含 Release 链接与双源地址），
  回滚 = 按目标版本条目下载安装。历史制品不删除；确需下架某版本时
  在 catalog 里移除该条目并在 CHANGELOG 说明，不要悄悄换包（校验和会对不上）。
