# catalog.json 与客户端接入

`catalog.json` 是官方可选插件的权威索引，由 `scripts/generate-catalog.mjs`
生成，**不要手改**。只有真实实现并完成构建的插件才会进入索引；
规划中、未上架的插件不在索引里，客户端不得推荐。

## 双源获取

按顺序尝试，任一成功即用：

1. 主：`https://cdn.jsdelivr.net/gh/aicentos/centfox-plugins@main/catalog.json`
2. 备：`https://raw.githubusercontent.com/aicentos/centfox-plugins/main/catalog.json`

插件包同理双源 + Release 兜底，地址在每个版本条目的 `download` 里：
`jsdelivr` → `raw` → `release`。下载后**必须**校验 `sha256`（及 `size`），
不一致换源重试，全部不一致则拒绝安装。

## 结构

```jsonc
{
  "schemaVersion": 1,
  "name": "centfox-plugins",
  "updatedAt": "2026-12-15",
  "sources": { "catalog": ["<jsdelivr>", "<raw>"], "packageOrder": ["jsdelivr", "raw", "release"] },
  "plugins": [{
    "id": "model3d-viewer",
    "name": { "zh": "3D 模型预览", "en": "3D Model Viewer" },
    "description": { "zh": "…", "en": "…" },
    "category": "file-preview",
    "version": "0.1.0",                    // 当前最新版本
    "pluginApiVersion": "^2.0.0",          // SDK 兼容声明，客户端先比对再下载
    "permissions": ["ui.slot.file-preview"],
    "capabilities": {
      "extensions": ["glb", "gltf", "obj", "stl", "fbx", "ply"],
      "mimeTypes": ["model/gltf-binary", "…"],
      "features": ["orbit", "zoom", "…"]
    },
    "icon": "https://cdn.jsdelivr.net/gh/…/plugins/model3d-viewer/icon.png",
    "source": "https://github.com/aicentos/centfox-plugins/tree/main/plugins/model3d-viewer",
    "changelog": "https://github.com/aicentos/centfox-plugins/blob/main/plugins/model3d-viewer/CHANGELOG.md",
    "latest": { /* 版本条目，同 versions[0] 中 version == 当前版本的那条 */ },
    "versions": [{                          // 历史版本，含 latest，降序
      "version": "0.1.0",
      "tag": "model3d-viewer-v0.1.0",
      "status": "released",                 // 或 pending-release（已构建未发 Release）
      "releasedAt": "2026-12-15",
      "releaseUrl": "https://github.com/aicentos/centfox-plugins/releases/tag/model3d-viewer-v0.1.0",
      "download": { "release": "…", "jsdelivr": "…", "raw": "…" },
      "sha256": "…",
      "size": 123456
    }]
  }]
}
```

## 客户端约定

- **动态推荐**：打开文件时先查本地已装插件；未装则按扩展名/MIME 匹配
  catalog 的 `capabilities`，匹配到才展示「安装并打开」；无匹配诚实提示
  暂不支持。禁止在客户端硬编码插件 ID 做推荐。
- **查更新**：已装版本 < `latest.version` 且 `pluginApiVersion` 兼容时提示更新。
- **回滚**：从 `versions[]` 选目标版本条目下载安装，流程与更新一致。
- **缓存**：catalog 可缓存但需带过期策略（如 6 小时）；jsDelivr 对 `@main`
  有缓存延迟，刚发布时 raw 源可能更新，客户端双源比对取 `updatedAt` 较新者。
- `status: "pending-release"` 的版本制品已在仓库双源可下，但 GitHub Release
  可能尚未创建，客户端优先用 jsdelivr/raw，不要只认 release 源。
