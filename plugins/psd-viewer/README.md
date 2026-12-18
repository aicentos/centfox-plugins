# PSD 预览 (`psd-viewer`)

Centfox 官方可选插件：在统一文件预览中打开 `psd` 文件。

- 合成图预览：适应窗口 / 100% 切换，透明区域棋盘格底纹。
- 图层树：组嵌套、隐藏图层、图层尺寸（不解码图层像素，大文件也快）。
- 本地解析（[ag-psd](https://github.com/Agamnentzar/ag-psd)，MIT），不上传文件；权限仅 `ui.slot.file-preview`。
- 上限 256 MB；未保存兼容合成图的 PSD 只能显示图层树。
- 开发：见仓库根 [docs/development.md](../../docs/development.md)；发布：见 [docs/releasing.md](../../docs/releasing.md)。
