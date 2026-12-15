import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const REPO = "aicentos/centfox-plugins";
export const CATALOG_SOURCES = [
	`https://cdn.jsdelivr.net/gh/${REPO}@main/catalog.json`,
	`https://raw.githubusercontent.com/${REPO}/main/catalog.json`,
];

export function readJson(path) {
	return JSON.parse(readFileSync(path, "utf-8"));
}

export function listPluginIds() {
	const dir = join(rootDir, "plugins");
	if (!existsSync(dir)) return [];
	return readdirSync(dir, { withFileTypes: true })
		.filter((e) => e.isDirectory() && existsSync(join(dir, e.name, "plugin.json")))
		.map((e) => e.name)
		.sort();
}

export function pluginDir(id) {
	return join(rootDir, "plugins", id);
}

export function loadPlugin(id) {
	const dir = pluginDir(id);
	const manifest = readJson(join(dir, "plugin.json"));
	const pkg = readJson(join(dir, "package.json"));
	const abilityPath = join(dir, "ability.json");
	const ability = existsSync(abilityPath) ? readJson(abilityPath) : null;
	const locales = {};
	for (const lang of ["zh", "en"]) {
		const p = join(dir, "locales", `${lang}.json`);
		if (existsSync(p)) locales[lang] = readJson(p);
	}
	return { id, dir, manifest, pkg, ability, locales };
}

export function sha256File(path) {
	return createHash("sha256").update(readFileSync(path)).digest("hex");
}

export function fileSize(path) {
	return statSync(path).size;
}

/** List entry names of a ZIP container (central directory), no deps. */
export function zipEntries(path) {
	const buf = readFileSync(path);
	// Find End Of Central Directory (signature 0x06054b50), scan from tail.
	let eocd = -1;
	for (let i = buf.length - 22; i >= 0 && i > buf.length - 22 - 65536; i -= 1) {
		if (buf.readUInt32LE(i) === 0x06054b50) {
			eocd = i;
			break;
		}
	}
	if (eocd < 0) throw new Error(`not a zip container: ${path}`);
	const count = buf.readUInt16LE(eocd + 10);
	let offset = buf.readUInt32LE(eocd + 16);
	const names = [];
	for (let n = 0; n < count; n += 1) {
		if (buf.readUInt32LE(offset) !== 0x02014b50) throw new Error(`bad central directory in ${path}`);
		const nameLen = buf.readUInt16LE(offset + 28);
		const extraLen = buf.readUInt16LE(offset + 30);
		const commentLen = buf.readUInt16LE(offset + 32);
		names.push(buf.subarray(offset + 46, offset + 46 + nameLen).toString("utf-8"));
		offset += 46 + nameLen + extraLen + commentLen;
	}
	return names;
}

/** Extract the `## [version]` section from a Keep-a-Changelog file. */
export function changelogSection(dir, version) {
	const path = join(dir, "CHANGELOG.md");
	if (!existsSync(path)) return null;
	const text = readFileSync(path, "utf-8");
	const lines = text.split("\n");
	const start = lines.findIndex((l) => l.startsWith(`## [${version}]`));
	if (start < 0) return null;
	let end = lines.length;
	for (let i = start + 1; i < lines.length; i += 1) {
		if (lines[i].startsWith("## [")) {
			end = i;
			break;
		}
	}
	return lines.slice(start, end).join("\n").trim();
}

const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

/** Structural validation shared by CI, catalog generation and release. */
export function validatePlugin(id) {
	const errors = [];
	const fail = (msg) => errors.push(`${id}: ${msg}`);
	let plugin;
	try {
		plugin = loadPlugin(id);
	} catch (err) {
		return [`${id}: cannot load plugin files: ${err.message}`];
	}
	const { dir, manifest, pkg, ability, locales } = plugin;
	if (manifest.id !== id) fail(`plugin.json id "${manifest.id}" != directory "${id}"`);
	if (!SEMVER.test(manifest.version ?? "")) fail(`plugin.json version "${manifest.version}" is not semver`);
	if (pkg.version !== manifest.version)
		fail(`package.json version ${pkg.version} != plugin.json version ${manifest.version}`);
	if (ability && (ability.slug !== id || ability.version !== manifest.version))
		fail("ability.json slug/version must match plugin.json id/version");
	if (!manifest.pluginApiVersion) fail("plugin.json missing pluginApiVersion (SDK compatibility)");
	if (!Array.isArray(manifest.permissions)) fail("plugin.json permissions must be an array");
	if (manifest.entry !== "dist/mf-manifest.json") fail(`unexpected entry "${manifest.entry}"`);
	if (!manifest.moduleFederation?.remoteName) fail("plugin.json missing moduleFederation.remoteName");
	if (!existsSync(join(dir, "README.md"))) fail("missing README.md");
	if (!existsSync(join(dir, "CHANGELOG.md"))) fail("missing CHANGELOG.md");
	else if (!changelogSection(dir, manifest.version)) fail(`CHANGELOG.md has no "## [${manifest.version}]" section`);
	if (manifest.icon && !existsSync(join(dir, manifest.icon))) fail(`icon not found: ${manifest.icon}`);
	for (const lang of ["zh", "en"]) {
		if (!locales[lang]?.["plugin.name"]) fail(`locales/${lang}.json missing plugin.name`);
		if (!locales[lang]?.["plugin.description"]) fail(`locales/${lang}.json missing plugin.description`);
	}
	const catalog = pkg.centfox?.catalog;
	if (!catalog) fail("package.json missing centfox.catalog metadata (category/extensions/features)");
	else {
		if (!catalog.category) fail("centfox.catalog.category is required");
		for (const ext of catalog.extensions ?? []) {
			if (ext !== ext.toLowerCase() || ext.startsWith("."))
				fail(`centfox.catalog extension "${ext}" must be lower-case without dot`);
		}
	}
	for (const script of ["build", "check"]) {
		if (!pkg.scripts?.[script]) fail(`package.json missing "${script}" script`);
	}
	return errors;
}

export function resolveIds(args) {
	const ids = args.filter((a) => !a.startsWith("--"));
	if (ids.length === 0 || ids.includes("--all")) return listPluginIds();
	for (const id of ids) {
		if (!listPluginIds().includes(id)) throw new Error(`unknown plugin: ${id} (have: ${listPluginIds().join(", ")})`);
	}
	return ids;
}

export function run(command, args, cwd = rootDir) {
	console.log(`$ ${command} ${args.join(" ")}  (cwd: ${cwd.replace(rootDir, ".")})`);
	const result = spawnSync(command, args, { cwd, stdio: "inherit", shell: process.platform === "win32" });
	if (result.status !== 0) throw new Error(`${command} ${args.join(" ")} exited with ${result.status}`);
}
