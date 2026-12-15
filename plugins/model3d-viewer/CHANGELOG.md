# Changelog — model3d-viewer

本插件独立版本化，格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)。
发布 tag：`model3d-viewer-v<version>`。

## [0.1.0] - 2026-12-15

### Added

- 首个正式版本，Centfox 官方可选插件仓库的第一个插件。
- GLB / GLTF / OBJ / STL / FBX / PLY 本地解析渲染（Three.js 按需加载，不上传）。
- 旋转 / 缩放 / 平移、自动居中、视角重置与恢复、线框 / 网格、动画播放。
- 模型信息（网格 / 顶点 / 三角面 / 材质 / 纹理 / 动画 / 包围盒）、缩略图、截图下载。
- 将模型信息与当前视角发送给 Agent；文件变更自动刷新并保留相机视角。
