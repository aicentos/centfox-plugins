import initSqlJs from "sql.js/dist/sql-wasm-inline.js";
import { describe, expect, it } from "vitest";
import { formatCell, isSqliteHeader, listTables, quoteIdent, readTable } from "./db";

describe("sqlite-viewer helpers", () => {
	it("recognizes the SQLite format 3 header only", () => {
		expect(isSqliteHeader(new TextEncoder().encode("SQLite format 3\0rest"))).toBe(true);
		expect(isSqliteHeader(new TextEncoder().encode("SQLite format 2\0"))).toBe(false);
		expect(isSqliteHeader(new Uint8Array([1, 2, 3]))).toBe(false);
	});
	it("quotes identifiers and formats cells", () => {
		expect(quoteIdent('we"ird')).toBe('"we""ird"');
		expect(formatCell(null)).toBe("NULL");
		expect(formatCell(new Uint8Array([1, 2]))).toBe("<blob 2 B>");
		expect(formatCell("x".repeat(600))).toHaveLength(501);
	});
});

describe("sqlite-viewer against a real database", () => {
	it("lists tables/views and reads rows with truncation info", async () => {
		const SQL = await initSqlJs();
		const db = new SQL.Database();
		try {
			db.run("CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, avatar BLOB)");
			db.run("INSERT INTO users VALUES (1, 'Ada', x'0102'), (2, NULL, NULL), (3, 'Bo', NULL)");
			db.run("CREATE VIEW user_names AS SELECT name FROM users");
			const tables = listTables(db);
			expect(tables.map((t) => [t.type, t.name])).toEqual([
				["table", "users"],
				["view", "user_names"],
			]);
			const data = readTable(db, "users", 2);
			expect(data.columns).toEqual(["id", "name", "avatar"]);
			expect(data.rows).toHaveLength(2);
			expect(data.totalRows).toBe(3);
			expect(data.truncated).toBe(true);
			expect(formatCell(data.rows[0]?.[2])).toBe("<blob 2 B>");
			// Exported bytes carry the real header the preview checks.
			expect(isSqliteHeader(db.export().slice(0, 16))).toBe(true);
		} finally {
			db.close();
		}
	});
});
