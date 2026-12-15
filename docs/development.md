# 开发指南

## 前置条件

- [Bun](https://bun.sh)（版本见根 `package.json` 的 `packageManager`）
- 一个 Centfox 桌面 App（安装调试用）
- 主仓库 [aicentos/centfox](https://github.com/aicentos/centfox) 的本地 checkout
  （SDK 链接用，见下）

## SDK 依赖现状（重要）

`@centfox-org/plugin-sdk`、`@centfox-org/plugin-vite`、`@centfox-org/ui`
**尚未发布到 npm**（2026-12-15 核实均为 404）。插件 `package.json` 里按
发布后的形态声明 semver（如 `^0.3.18`），根 `package.json` 的 `overrides`
临时把它们指向主仓库 checkout：

```text
.centfox-main/   # gitignored：本地软链到 ../centfox，CI 里 checkout 主仓库
```

```bash
bun run bootstrap            # 建 .centfox-main 链接 + bun install
bun run bootstrap --build-sdk  # SDK dist 缺失时顺带在主仓库构建
```

SDK 发布到 npm 后：删除根 `overrides`、删 `.centfox-main` 约定、
CI 去掉主仓库 checkout，本仓库即可纯 registry 构建。在此之前不要把
`overrides` 删掉假装能装——`bun install` 会直接 404。

## 日常命令

```bash
bun run list                       # 插件清单
bun run validate [id]              # 结构校验：id/版本三处一致、i18n、CHANGELOG、catalog 元数据
bun run test <id>                  # typecheck + 单测（--shared 连共享包一起）
bun run build <id>                 # vite build → release/*.centfoxpkg → 暂存 releases/<id>/
bun run package <id>               # 构建 + 包内容清单 + SHA-256
bun run catalog                    # 重新生成 catalog.json（改版本/格式/能力后必跑）
bun run catalog:check              # CI 用：catalog 过期则失败
bun run changed -- --base <sha>    # 变更影响的插件（CI 矩阵同款逻辑）
bun run new-plugin <id> --name "名" --extensions a,b
```

## 插件规范

- 目录：`plugins/<id>/`，`id` 为 kebab-case 且与 `plugin.json#id` 一致。
- 必备文件：`plugin.json`、`package.json`、`ability.json`、`locales/{zh,en}.json`、
  `README.md`、`CHANGELOG.md`、`icon.png`、`src/index.tsx`、`vite.config.ts`、`tsconfig.json`。
  `bun run validate` 会逐项检查。
- 版本三处一致：`plugin.json` = `package.json` = `ability.json`，且 CHANGELOG
  有对应 `## [x.y.z]` 段。
- `package.json#centfox.catalog` 声明分类、扩展名、MIME 与功能列表，
  是 `catalog.json` 的数据源；扩展名小写不带点。**只声明真实实现的能力**——
  声明了但组件做不到，用户点下去就是无效按钮，客户端动态推荐也会误导。
- 重型依赖（解析器、渲染库）必须 `loadComponent` + 动态 import 按需加载，
  入口保持轻量；插件异常不得拖垮宿主，失败降级为预览内错误 + 重试。
- 本地文件本地处理，不擅自上传第三方服务；权限最小化，只声明实际用到的。
- 共享逻辑进 `shared/`（第二个插件需要时才抽）；合同细节查主仓库
  `docs/plugin/` 手册，不要在本仓库复制一份。
- 样式：Tailwind utility + 宿主语义 token；用 `@centfox-org/ui` 时
  `vite.config.ts` 必须 `hostUi: true` 且声明该依赖。

## CI

`.github/workflows/ci.yml`：先用 `scripts/changed-plugins.mjs` 算出受影响
插件（改 `shared/`、`scripts/`、根配置或 workflow = 全部；只改 docs/模板 = 无），
再矩阵并行对每个插件跑 validate + typecheck + 单测 + 构建打包 + catalog 校验。
