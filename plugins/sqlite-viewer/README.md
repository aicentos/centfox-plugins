# SQLite 数据库预览 (`sqlite-viewer`)

Centfox 官方可选插件：在统一文件预览中打开 `sqlite` / `sqlite3` / `db` 文件。

- 表 / 视图列表、数据行预览（每表前 200 行，含总行数与截断提示）、建表 SQL。
- 只读：文件读入内存副本（[sql.js](https://github.com/sql-js/sql.js)，MIT，wasm 内联打包无网络请求），原文件不写入；不上传。
- 权限仅 `ui.slot.file-preview`；上限 128 MB；非 SQLite 文件头直接报错，不猜格式。
- 开发：见仓库根 [docs/development.md](../../docs/development.md)；发布：见 [docs/releasing.md](../../docs/releasing.md)。
