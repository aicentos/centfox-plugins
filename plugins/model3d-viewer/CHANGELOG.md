# Changelog — model3d-viewer

本插件独立版本化，格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)。
发布 tag：`model3d-viewer-v<version>`。

## [0.1.2] - 2026-12-15

### Changed

- 视觉重做：跟随宿主明/暗主题的渐变舞台（透明画布透出主题背景，不再固定黑底）、柔和三点光 + ACES 色调映射 + 地面软阴影、细腻低对比网格、毛玻璃浮动工具栏（图标 + 文字、圆角胶囊、主题色选中态）、右下模型信息卡、操作提示弱化为左下角小字、加载骨架屏与毛玻璃错误卡。截图自动合成主题底色。

## [0.1.1] - 2026-12-15

### Added

- 键盘快捷键：模型加载后按 `R`（或 `0`）重置视角（输入框聚焦或带修饰键时不触发），操作提示同步说明。
- 模型信息栏补充包围盒尺寸（宽 × 高 × 深）。

### Fixed

- 修复真机运行时错误 `Failed to execute 'removeChild'`：0.1.0 用 `replaceChildren` 把 Three.js canvas 塞进 React 管理的容器，删掉了 React 的加载/错误浮层节点，后续渲染/卸载即崩溃。0.1.1 改为专用 canvas 宿主元素（React 不向其渲染任何子节点），canvas 只 append 一次，cleanup 时先检查 `parentNode` 再安全移除，StrictMode 双挂载与重复初始化均安全；新增 fake-DOM 回归测试覆盖挂载/卸载/重挂载。
- 消除 `THREE.Clock` 废弃警告：改用自管帧计时器（首帧 delta 为 0、后台切回时钳制最大 delta）。

### Changed

- catalog 每个版本新增 `download.githubApi` 下载渠道（GitHub Contents API），含 0.1.0 历史条目；下载顺序为 jsdelivr → raw → githubApi → release。

## [0.1.0] - 2026-12-15

### Added

- 首个正式版本，Centfox 官方可选插件仓库的第一个插件。
- GLB / GLTF / OBJ / STL / FBX / PLY 本地解析渲染（Three.js 按需加载，不上传）。
- 旋转 / 缩放 / 平移、自动居中、视角重置与恢复、线框 / 网格、动画播放。
- 模型信息（网格 / 顶点 / 三角面 / 材质 / 纹理 / 动画 / 包围盒）、缩略图、截图下载。
- 将模型信息与当前视角发送给 Agent；文件变更自动刷新并保留相机视角。
