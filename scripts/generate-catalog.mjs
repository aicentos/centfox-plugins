import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
	CATALOG_SOURCES,
	fileSize,
	listPluginIds,
	loadPlugin,
	REPO,
	rootDir,
	sha256File,
	validatePlugin,
} from "./lib/plugins.mjs";

/**
 * Generate catalog.json — the plugin index clients fetch from dual sources:
 *   1. https://cdn.jsdelivr.net/gh/aicentos/centfox-plugins@main/catalog.json
 *   2. https://raw.githubusercontent.com/aicentos/centfox-plugins/main/catalog.json
 * Package downloads are multi-source too (jsDelivr + raw + GitHub Contents
 * API from releases/ on main) plus the GitHub Release asset. History is
 * preserved: versions already
 * in catalog.json are kept, so clients can check updates and roll back.
 *
 * Usage:
 *   node scripts/generate-catalog.mjs                 # regenerate
 *   node scripts/generate-catalog.mjs --check         # fail if stale
 *   node scripts/generate-catalog.mjs --release <id>  # mark current version released (CI)
 */
const args = process.argv.slice(2);
const catalogPath = join(rootDir, "catalog.json");
const previous = existsSync(catalogPath) ? JSON.parse(readFileSync(catalogPath, "utf-8")) : { plugins: [] };
const prevById = new Map((previous.plugins ?? []).map((p) => [p.id, p]));
const releaseIdx = args.indexOf("--release");
const releasingId = releaseIdx >= 0 ? args[releaseIdx + 1] : null;
const today = new Date().toISOString().slice(0, 10);

function versionEntry(id, version, prevEntry) {
	const tag = `${id}-v${version}`;
	const pkgName = `${id}-${version}.centfoxpkg`;
	const staged = join(rootDir, "releases", id, pkgName);
	const released = releasingId === id || prevEntry?.status === "released";
	return {
		version,
		tag,
		status: released ? "released" : "pending-release",
		releasedAt: released ? (prevEntry?.releasedAt ?? today) : null,
		releaseUrl: `https://github.com/${REPO}/releases/tag/${tag}`,
		download: {
			release: `https://github.com/${REPO}/releases/download/${tag}/${pkgName}`,
			jsdelivr: `https://cdn.jsdelivr.net/gh/${REPO}@main/releases/${id}/${pkgName}`,
			raw: `https://raw.githubusercontent.com/${REPO}/main/releases/${id}/${pkgName}`,
			githubApi: `https://api.github.com/repos/${REPO}/contents/releases/${id}/${pkgName}?ref=main`,
		},
		sha256: existsSync(staged) ? sha256File(staged) : (prevEntry?.sha256 ?? null),
		size: existsSync(staged) ? fileSize(staged) : (prevEntry?.size ?? null),
	};
}

const plugins = [];
for (const id of listPluginIds()) {
	const errors = validatePlugin(id);
	if (errors.length > 0) throw new Error(errors.join("\n"));
	const { manifest, pkg, locales } = loadPlugin(id);
	const prev = prevById.get(id);
	const prevVersions = new Map((prev?.versions ?? []).map((v) => [v.version, v]));
	// History: every staged package in releases/<id>/ plus previously recorded
	// versions, newest first (semver-ish descending).
	const stagedVersions = existsSync(join(rootDir, "releases", id))
		? readdirSync(join(rootDir, "releases", id))
				.map((f) => f.match(new RegExp(`^${id}-(.+)\\.centfoxpkg$`))?.[1])
				.filter(Boolean)
		: [];
	const versionSet = new Set([manifest.version, ...stagedVersions, ...prevVersions.keys()]);
	const versions = [...versionSet]
		.sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
		.map((v) => versionEntry(id, v, prevVersions.get(v)));
	plugins.push({
		id,
		name: { zh: locales.zh["plugin.name"], en: locales.en["plugin.name"] },
		description: { zh: locales.zh["plugin.description"], en: locales.en["plugin.description"] },
		category: pkg.centfox.catalog.category,
		version: manifest.version,
		pluginApiVersion: manifest.pluginApiVersion,
		permissions: manifest.permissions,
		capabilities: {
			extensions: pkg.centfox.catalog.extensions ?? [],
			mimeTypes: pkg.centfox.catalog.mimeTypes ?? [],
			features: pkg.centfox.catalog.features ?? [],
		},
		icon: `https://cdn.jsdelivr.net/gh/${REPO}@main/plugins/${id}/${manifest.icon}`,
		source: `https://github.com/${REPO}/tree/main/plugins/${id}`,
		changelog: `https://github.com/${REPO}/blob/main/plugins/${id}/CHANGELOG.md`,
		latest: versions.find((v) => v.version === manifest.version),
		versions,
	});
}

const catalog = {
	schemaVersion: 1,
	name: "centfox-plugins",
	description:
		"Centfox 官方可选插件索引。客户端按 sources 顺序多源获取 catalog 与插件包（jsdelivr/raw/githubApi/release），校验 sha256 后安装；versions 含历史版本，可回滚。",
	updatedAt: previous.updatedAt ?? today,
	sources: { catalog: CATALOG_SOURCES, packageOrder: ["jsdelivr", "raw", "githubApi", "release"] },
	plugins,
};

const rendered = (c) => `${JSON.stringify(c, null, "\t")}\n`;
const withoutDate = (c) => rendered({ ...c, updatedAt: "" });
if (withoutDate(catalog) !== withoutDate(previous)) catalog.updatedAt = today;

if (args.includes("--check")) {
	if (!existsSync(catalogPath) || readFileSync(catalogPath, "utf-8") !== rendered(catalog)) {
		console.error("✗ catalog.json is stale — run: bun run catalog");
		process.exit(1);
	}
	console.log("✓ catalog.json up to date");
} else {
	writeFileSync(catalogPath, rendered(catalog));
	console.log(`✓ catalog.json written (${plugins.length} plugin(s), updatedAt ${catalog.updatedAt})`);
}
