import { cpSync, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { rootDir } from "./lib/plugins.mjs";

/**
 * Scaffold a new file-preview plugin from templates/file-preview-plugin.
 * Usage: node scripts/new-plugin.mjs <id> [--name "显示名"] [--extensions glb,gltf]
 */
const args = process.argv.slice(2);
const id = args[0];
if (!id || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) throw new Error("usage: new-plugin <kebab-case-id>");
const opt = (name, fallback) => {
	const i = args.indexOf(name);
	return i >= 0 ? args[i + 1] : fallback;
};
const name = opt("--name", id);
const extensions = opt("--extensions", "txt")
	.split(",")
	.map((e) => e.trim().toLowerCase().replace(/^\./, ""));
const dest = join(rootDir, "plugins", id);
if (existsSync(dest)) throw new Error(`plugins/${id} already exists`);
cpSync(join(rootDir, "templates", "file-preview-plugin"), dest, { recursive: true });

const remoteName = id.replaceAll("-", "_");
const replacements = {
	__PLUGIN_ID__: id,
	__PLUGIN_NAME__: name,
	__REMOTE_NAME__: remoteName,
	__EXTENSIONS_JSON__: JSON.stringify(extensions),
	__EXTENSIONS_CSV__: extensions.join(", "),
};
function walk(dir) {
	for (const entry of readdirSync(dir)) {
		const path = join(dir, entry);
		if (statSync(path).isDirectory()) walk(path);
		else if (/\.(json|md|ts|tsx|css)$/.test(entry)) {
			let text = readFileSync(path, "utf-8");
			for (const [token, value] of Object.entries(replacements)) text = text.replaceAll(token, value);
			writeFileSync(path, text);
		}
	}
}
walk(dest);
console.log(`✓ plugins/${id} created from template`);
console.log("Next: replace icon.png, implement src/Preview.tsx, then:");
console.log(`  bun install && bun run validate ${id} && bun run build ${id} && bun run catalog`);
