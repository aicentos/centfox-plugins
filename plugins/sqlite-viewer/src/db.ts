export const SQLITE_EXTENSIONS = ["sqlite", "sqlite3", "db"] as const;
export const SQLITE_MIME_TYPES = ["application/vnd.sqlite3", "application/x-sqlite3"] as const;
/** Whole file is loaded into an in-memory copy; cap it to protect the host. */
export const MAX_SQLITE_BYTES = 128 * 1024 * 1024;
export const ROW_LIMIT = 200;

const HEADER = "SQLite format 3\0";

export function isSqliteHeader(bytes: Uint8Array): boolean {
	if (bytes.length < HEADER.length) return false;
	for (let i = 0; i < HEADER.length; i += 1) {
		if (bytes[i] !== HEADER.charCodeAt(i)) return false;
	}
	return true;
}

/** Quote an identifier coming from sqlite_master (never from user input). */
export function quoteIdent(name: string): string {
	return `"${name.replaceAll('"', '""')}"`;
}

export function formatCell(value: unknown): string {
	if (value === null || value === undefined) return "NULL";
	if (value instanceof Uint8Array) return `<blob ${value.length} B>`;
	const text = String(value);
	return text.length > 500 ? `${text.slice(0, 500)}…` : text;
}

export interface TableInfo {
	name: string;
	type: "table" | "view";
	sql: string | null;
}

export interface TableData {
	columns: string[];
	rows: unknown[][];
	totalRows: number | null;
	truncated: boolean;
}

/** Minimal structural subset of sql.js Database used here (keeps tests light). */
export interface SqlDatabase {
	exec(sql: string): Array<{ columns: string[]; values: unknown[][] }>;
}

export function listTables(db: SqlDatabase): TableInfo[] {
	const [result] = db.exec(
		"SELECT type, name, sql FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY type, name",
	);
	if (!result) return [];
	return result.values.map((row) => ({
		type: row[0] === "view" ? "view" : "table",
		name: String(row[1]),
		sql: row[2] == null ? null : String(row[2]),
	}));
}

export function readTable(db: SqlDatabase, name: string, limit = ROW_LIMIT): TableData {
	const ident = quoteIdent(name);
	let totalRows: number | null = null;
	try {
		const [count] = db.exec(`SELECT COUNT(*) FROM ${ident}`);
		const value = count?.values[0]?.[0];
		totalRows = typeof value === "number" ? value : null;
	} catch {
		totalRows = null;
	}
	const [result] = db.exec(`SELECT * FROM ${ident} LIMIT ${Math.max(1, Math.floor(limit))}`);
	const rows = result?.values ?? [];
	return {
		columns: result?.columns ?? [],
		rows,
		totalRows,
		truncated: totalRows !== null && totalRows > rows.length,
	};
}
