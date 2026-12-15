# 3D 模型预览 (`model3d-viewer`)

Centfox **官方可选插件**（按需安装，不随客户端预装），在统一文件预览中打开
3D 模型文件：`.glb`、`.gltf`、`.obj`、`.stl`、`.fbx`、`.ply`。
经文件预览槽位（`ui.slot.file-preview`）接入，本地解析渲染，不上传。

## 功能

- Three.js 渲染：材质 / 纹理、影棚灯光
- 旋转 / 缩放 / 平移（OrbitControls）、自动居中、视角重置与恢复
- 线框 / 地面网格开关；动画播放（GLTF / FBX clips）
- 模型信息：网格、顶点、三角面、材质、纹理、动画、文件大小、包围盒
- 截图下载（当前视口 PNG）；缩略图（离屏渲染 + 缓存，GPU 资源释放）
- 将模型信息与当前相机视角发送给 Agent（`image-region` 全帧 + 结构化描述；
  SDK 上下文暂无原始图片附件字段，PNG 本身走截图下载）
- 文件变更自动刷新并保留相机视角（宿主 view-state）；解析失败降级为预览内错误 + 重试
- 入口是 `loadComponent` 懒加载桩；Three.js 与各格式 loader 首次使用时动态
  import，启动成本为零

已知限制：`.gltf` / `.obj` / `.fbx` 引用的外部资源（独立 `.bin` / 纹理 /
`.mtl`）不解析——自包含文件（GLB、内嵌 FBX）可完整渲染。超过 256 MB 的文件拒绝预览。

## 安装

在 Centfox 能力市场搜索「3D 模型预览」安装；或打开任意 GLB 等文件时，
预览的动态推荐会匹配本插件并提供「安装并打开」。
索引与下载（双源 + 校验和）见仓库根 [`catalog.json`](../../catalog.json)。

## 开发

```bash
# 仓库根目录
bun run bootstrap            # 链接主仓库 SDK 并安装依赖（见 docs/development.md）
bun run validate model3d-viewer
bun run test model3d-viewer  # typecheck + 单测
bun run build model3d-viewer # 构建并暂存 releases/model3d-viewer/*.centfoxpkg
```

版本与更新日志见 [CHANGELOG.md](CHANGELOG.md)，发布流程见
[../../docs/releasing.md](../../docs/releasing.md)。
