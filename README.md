# centfox-plugins

Centfox **官方可选插件** monorepo：按需安装的扩展插件，不增加客户端默认安装体积。
核心预装插件（office / media / svg / data viewer）留在主仓库
[aicentos/centfox](https://github.com/aicentos/centfox)，本仓库负责官方扩展能力，
能力市场负责发现与分发。

> 主仓库提供能力，插件仓库扩展能力，能力市场发现和分发能力。

## 插件清单

| 插件 | 用途 | 格式 | 版本 | 状态 |
| --- | --- | --- | --- | --- |
| [`model3d-viewer`](plugins/model3d-viewer/) | 3D 模型预览 | GLB / GLTF / OBJ / STL / FBX / PLY | 0.1.2 | 已发布 |
| [`psd-viewer`](plugins/psd-viewer/) | Photoshop 预览（合成图 + 图层树） | PSD | 0.1.0 | 待发布（pending-release） |
| [`sqlite-viewer`](plugins/sqlite-viewer/) | SQLite 只读预览（表/视图/行/SQL） | SQLite / SQLite3 / DB | 0.1.0 | 待发布（pending-release） |
| `dxf-viewer` | CAD 工程图（仅 DXF，DWG 专有格式不声明） | — | — | 规划中，未实现 |
| `mindmap-viewer` | 思维导图（mm/opml/xmind） | — | — | 规划中，未实现 |
| `parquet-viewer` | 数据文件 | — | — | 规划中，未实现 |
| `archive-viewer` | 压缩包（tar/tgz/gz；zip 已预装） | — | — | 规划中，未实现 |

规划中 = 只有路线图、没有实现，**不会**出现在 `catalog.json` 里，
客户端也不会推荐安装不存在的插件。已实现插件的权威索引是
[`catalog.json`](catalog.json)（含版本、格式、能力、双源下载地址与 SHA-256）。

## 仓库结构

```text
centfox-plugins/
├── plugins/            # 官方可选插件（每插件独立版本 / CHANGELOG / 发布 tag）
│   ├── model3d-viewer/
│   ├── psd-viewer/
│   └── sqlite-viewer/
├── shared/             # 插件共享代码（preview-kit 纯逻辑工具）
├── templates/          # 新插件模板（bun run new-plugin 生成）
├── scripts/            # 校验 / 变更识别 / 构建打包 / catalog 生成 / 发布准备
├── docs/               # 开发、发布、catalog 与客户端接入文档
├── releases/           # 已发布 .centfoxpkg 制品（catalog 双源下载源，必须提交）
├── catalog.json        # 插件索引（脚本生成，勿手改）
└── .github/workflows/  # CI（变更插件矩阵）+ 按 tag 独立发布
```

## 快速开始

```bash
bun run bootstrap     # 链接主仓库 SDK + 安装依赖（SDK 未上 npm，见 docs/development.md）
bun run list          # 列出插件
bun run validate      # 结构校验（清单/版本/i18n/CHANGELOG/catalog 元数据）
bun run test model3d-viewer
bun run build model3d-viewer   # 产出并暂存 releases/model3d-viewer/*.centfoxpkg
bun run catalog       # 重新生成 catalog.json
bun run acceptance    # 本地模拟安装/升级/回滚/卸载/重装 + GLB 匹配验收
```

新建插件：

```bash
bun run new-plugin cad-viewer --name "CAD 图纸预览" --extensions dwg,dxf
```

## 分发与更新

- 每插件独立版本 tag（如 `model3d-viewer-v0.1.0`）触发 GitHub Actions：
  测试 → 构建 `.centfoxpkg` → 校验和 → GitHub Release → 回写 `catalog.json` 与 `releases/`。
- 客户端双源获取索引（jsDelivr 主、raw 备）与插件包，校验 SHA-256 后安装；
  `catalog.json` 记录 latest + 历史版本，支持查更新与回滚。
- 细节见 [docs/catalog.md](docs/catalog.md) 与 [docs/releasing.md](docs/releasing.md)。

## 文档

- [docs/development.md](docs/development.md) — 本地开发、SDK 链接、插件规范
- [docs/releasing.md](docs/releasing.md) — 版本、tag、发布与回滚
- [docs/catalog.md](docs/catalog.md) — catalog 结构与客户端接入约定
- [docs/audit-2026-12-18.md](docs/audit-2026-12-18.md) — 对照上游 presets/marketplace 的缺口审计

插件合同（清单字段、槽位、权限）以主仓库 `docs/plugin/` 手册为准，
随 `@centfox-org/plugin-sdk` 分发；本仓库文档不维护合同副本。

## 许可证

Apache-2.0，见 [LICENSE](LICENSE) 与 [NOTICE](NOTICE)。
