# templates/

新插件模板。用脚手架生成，不要手工复制后漏改占位符：

```bash
bun run new-plugin cad-viewer --name "CAD 图纸预览" --extensions dwg,dxf
```

| 模板 | 用途 |
| --- | --- |
| [`file-preview-plugin/`](file-preview-plugin/) | 文件预览插件（`ui.slot.file-preview`）：清单、i18n、懒加载入口、最小预览组件、测试与打包配置 |

模板里的 `__PLUGIN_ID__` / `__PLUGIN_NAME__` / `__REMOTE_NAME__` /
`__EXTENSIONS_JSON__` / `__EXTENSIONS_CSV__` 由 `scripts/new-plugin.mjs` 替换。
模板规则不在这里维护副本——插件合同以主仓库 `docs/plugin/` 手册为准
（随 `@centfox-org/plugin-sdk` 分发），模板只是工程快照。
