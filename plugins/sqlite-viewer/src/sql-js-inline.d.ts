declare module "sql.js/dist/sql-wasm-inline.js" {
	import type { SqlJsStatic } from "sql.js";
	/** sql.js build with the wasm binary inlined: no locateFile/network needed. */
	export default function initSqlJs(): Promise<SqlJsStatic>;
}
