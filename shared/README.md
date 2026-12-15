# shared/

官方插件之间共享的代码。当前只有一个包：

| 包 | 用途 |
| --- | --- |
| [`preview-kit`](preview-kit/) | 无依赖纯逻辑工具（扩展名、字节/计数格式化等），可单测 |

## 抽取原则

- 第二个插件真的需要同一段逻辑时才抽，不要预先抽象。
- 共享包保持无 React、无宿主 SDK、无重型渲染依赖；需要这些的留在插件内。
- 共享包是 monorepo 内部包（`workspace:*`），构建时打进插件 bundle，
  不单独发布；改共享包会触发全部插件的 CI（见 `scripts/changed-plugins.mjs`）。
