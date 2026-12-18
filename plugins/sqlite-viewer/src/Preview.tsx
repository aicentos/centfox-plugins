import type { PluginFilePreviewProps } from "@centfox-org/plugin-sdk";
import { formatBytes } from "@centfox-plugins/preview-kit";
import initSqlJs from "sql.js/dist/sql-wasm-inline.js";
import { useEffect, useMemo, useState } from "react";
import {
	formatCell,
	isSqliteHeader,
	listTables,
	MAX_SQLITE_BYTES,
	readTable,
	ROW_LIMIT,
	type TableData,
	type TableInfo,
} from "./db";

interface Loaded {
	tables: TableInfo[];
	/** Live in-memory copy; closed on unmount/file change. */
	close: () => void;
	read: (name: string) => TableData;
}

/**
 * SQLite preview: read-only in-memory copy via sql.js (wasm inlined in the
 * bundle, no network fetch). The original file is never written.
 */
export default function Preview({ file }: PluginFilePreviewProps) {
	const [loaded, setLoaded] = useState<Loaded | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [selected, setSelected] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;
		let close: (() => void) | null = null;
		setLoaded(null);
		setError(null);
		setSelected(null);
		(async () => {
			if (file.size > MAX_SQLITE_BYTES) throw new Error(`文件过大（${formatBytes(file.size)}），超过预览上限`);
			const buffer = await file.readBytes({ maxBytes: MAX_SQLITE_BYTES });
			if (!isSqliteHeader(new Uint8Array(buffer.slice(0, 16)))) {
				throw new Error("不是有效的 SQLite 数据库（缺少 SQLite format 3 文件头）");
			}
			const SQL = await initSqlJs();
			const db = new SQL.Database(new Uint8Array(buffer));
			close = () => db.close();
			const tables = listTables(db);
			if (cancelled) {
				db.close();
				return;
			}
			setLoaded({ tables, close: () => db.close(), read: (name) => readTable(db, name) });
			setSelected(tables[0]?.name ?? null);
		})().catch((err: unknown) => {
			if (!cancelled) setError(err instanceof Error ? err.message : "无法预览此文件");
		});
		return () => {
			cancelled = true;
			close?.();
		};
	}, [file]);

	const data = useMemo<TableData | null>(() => {
		if (!loaded || !selected) return null;
		try {
			return loaded.read(selected);
		} catch {
			return null;
		}
	}, [loaded, selected]);

	if (error) return <div className="p-4 text-sm">%error.read%：{error}</div>;
	if (!loaded) return <div className="p-4 text-sm">%state.loading%</div>;
	const current = loaded.tables.find((t) => t.name === selected);
	return (
		<div className="flex h-full min-h-0">
			<aside className="w-56 shrink-0 overflow-auto border-r p-3 text-xs">
				<div className="mb-2 font-medium">
					{file.name} · {formatBytes(file.size)}
				</div>
				<div className="mb-2 opacity-60">表 / 视图（{loaded.tables.length}）· 只读</div>
				{loaded.tables.length === 0 && <div className="opacity-60">空数据库</div>}
				{loaded.tables.map((table) => (
					<button
						key={`${table.type}-${table.name}`}
						type="button"
						className={`block w-full truncate rounded px-2 py-1 text-left ${table.name === selected ? "bg-black/10 dark:bg-white/10" : ""}`}
						title={table.name}
						onClick={() => setSelected(table.name)}
					>
						{table.type === "view" ? "◫" : "▦"} {table.name}
					</button>
				))}
			</aside>
			<div className="flex min-w-0 flex-1 flex-col">
				{current && (
					<div className="border-b px-4 py-2 text-xs opacity-80">
						{current.name}
						{data?.totalRows !== null && data ? ` · ${data.totalRows} 行` : ""}
						{data?.truncated ? ` · 仅显示前 ${ROW_LIMIT} 行` : ""}
					</div>
				)}
				<div className="min-h-0 flex-1 overflow-auto">
					{data && data.columns.length > 0 ? (
						<table className="min-w-full border-collapse text-xs">
							<thead>
								<tr>
									{data.columns.map((col) => (
										<th key={col} className="border-b px-3 py-1.5 text-left font-medium whitespace-nowrap">
											{col}
										</th>
									))}
								</tr>
							</thead>
							<tbody>
								{data.rows.map((row, i) => (
									<tr key={i}>
										{row.map((cell, j) => (
											<td key={j} className="border-b px-3 py-1 whitespace-nowrap opacity-90">
												{formatCell(cell)}
											</td>
										))}
									</tr>
								))}
							</tbody>
						</table>
					) : (
						<div className="p-4 text-sm opacity-60">{current ? "无数据行" : "选择左侧的表查看数据"}</div>
					)}
				</div>
				{current?.sql && (
					<pre className="max-h-28 overflow-auto border-t p-3 text-xs whitespace-pre-wrap opacity-70">{current.sql}</pre>
				)}
			</div>
		</div>
	);
}
