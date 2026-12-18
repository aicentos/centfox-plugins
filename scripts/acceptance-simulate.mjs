import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";
import { REPO, rootDir } from "./lib/plugins.mjs";

/**
 * Local acceptance simulation for the plugin catalog + staged packages.
 * No network: "downloads" read the same bytes from releases/ that the
 * jsdelivr / raw / githubApi / release URLs would serve from main.
 *
 * Simulates the client flow for model3d-viewer (versions derived from
 * catalog, never hardcoded):
 *   install oldest -> discover update -> upgrade -> rollback
 *   -> uninstall -> reinstall latest
 * verifying version + sha256 at every step, then builds a minimal valid
 * GLB and checks extension/MIME matching against the catalog plus GLB
 * header/JSON-chunk parsing.
 *
 * Usage: node scripts/acceptance-simulate.mjs   (prints PASS, exit 0)
 */

const PLUGIN_ID = "model3d-viewer";

let step = 0;
function ok(label) {
	step += 1;
	console.log(`✓ [${step}] ${label}`);
}

function sha256(buf) {
	return createHash("sha256").update(buf).digest("hex");
}

function compareSemver(a, b) {
	const pa = a.split(".").map(Number);
	const pb = b.split(".").map(Number);
	for (let i = 0; i < 3; i += 1) {
		if (pa[i] !== pb[i]) return pa[i] - pb[i];
	}
	return 0;
}

/** Read one entry from a ZIP container (store/deflate), no deps. */
function zipEntry(buf, wanted) {
	let eocd = -1;
	for (let i = buf.length - 22; i >= 0 && i > buf.length - 22 - 65536; i -= 1) {
		if (buf.readUInt32LE(i) === 0x06054b50) {
			eocd = i;
			break;
		}
	}
	assert.ok(eocd >= 0, "package is not a zip container");
	const count = buf.readUInt16LE(eocd + 10);
	let offset = buf.readUInt32LE(eocd + 16);
	for (let n = 0; n < count; n += 1) {
		assert.equal(buf.readUInt32LE(offset), 0x02014b50, "bad central directory");
		const method = buf.readUInt16LE(offset + 10);
		const compressedSize = buf.readUInt32LE(offset + 20);
		const nameLen = buf.readUInt16LE(offset + 28);
		const extraLen = buf.readUInt16LE(offset + 30);
		const commentLen = buf.readUInt16LE(offset + 32);
		const localOffset = buf.readUInt32LE(offset + 42);
		const name = buf.subarray(offset + 46, offset + 46 + nameLen).toString("utf-8");
		if (name === wanted) {
			assert.equal(buf.readUInt32LE(localOffset), 0x04034b50, "bad local header");
			const localNameLen = buf.readUInt16LE(localOffset + 26);
			const localExtraLen = buf.readUInt16LE(localOffset + 28);
			const dataStart = localOffset + 30 + localNameLen + localExtraLen;
			const data = buf.subarray(dataStart, dataStart + compressedSize);
			if (method === 0) return Buffer.from(data);
			assert.equal(method, 8, `unsupported zip method ${method}`);
			return inflateRawSync(data);
		}
		offset += 46 + nameLen + extraLen + commentLen;
	}
	throw new Error(`entry ${wanted} not found in package`);
}

// --- catalog invariants -----------------------------------------------------
const catalog = JSON.parse(readFileSync(join(rootDir, "catalog.json"), "utf-8"));
assert.equal(catalog.schemaVersion, 1);
assert.deepEqual(catalog.sources.packageOrder, ["jsdelivr", "raw", "githubApi", "release"]);
const plugin = catalog.plugins.find((p) => p.id === PLUGIN_ID);
assert.ok(plugin, `${PLUGIN_ID} missing from catalog`);
const NEW_VERSION = plugin.latest.version;
const OLD_VERSION = plugin.versions[plugin.versions.length - 1].version;
assert.notEqual(OLD_VERSION, NEW_VERSION, "need at least two versions to simulate upgrade/rollback");
assert.equal(plugin.version, NEW_VERSION, "catalog plugin.version must be latest");
assert.equal(plugin.latest.version, NEW_VERSION);
const byVersion = new Map(plugin.versions.map((v) => [v.version, v]));
assert.ok(byVersion.has(OLD_VERSION) && byVersion.has(NEW_VERSION), "versions must contain oldest and latest");
const sorted = [...plugin.versions.map((v) => v.version)].sort((a, b) => compareSemver(b, a));
assert.deepEqual(
	plugin.versions.map((v) => v.version),
	sorted,
	"versions must be newest-first",
);
ok(`catalog: latest=${NEW_VERSION}, versions=[${sorted.join(", ")}], packageOrder含 githubApi`);

for (const entry of plugin.versions) {
	const pkgName = `${PLUGIN_ID}-${entry.version}.centfoxpkg`;
	assert.equal(
		entry.download.githubApi,
		`https://api.github.com/repos/${REPO}/contents/releases/${PLUGIN_ID}/${pkgName}?ref=main`,
		`${entry.version} download.githubApi`,
	);
	assert.ok(entry.download.jsdelivr.endsWith(`/releases/${PLUGIN_ID}/${pkgName}`));
	assert.ok(entry.download.raw.endsWith(`/releases/${PLUGIN_ID}/${pkgName}`));
	assert.ok(entry.download.release.endsWith(`/${entry.tag}/${pkgName}`));
	assert.ok(["pending-release", "released"].includes(entry.status), `${entry.version} status`);
	const staged = join(rootDir, "releases", PLUGIN_ID, pkgName);
	assert.ok(existsSync(staged), `staged package missing: ${staged}`);
	const bytes = readFileSync(staged);
	assert.equal(sha256(bytes), entry.sha256, `${entry.version} sha256 vs catalog`);
	assert.equal(statSync(staged).size, entry.size, `${entry.version} size vs catalog`);
	const manifest = JSON.parse(zipEntry(bytes, "plugin.json").toString("utf-8"));
	assert.equal(manifest.id, PLUGIN_ID);
	assert.equal(manifest.version, entry.version, `${entry.version} plugin.json inside package`);
	ok(`${entry.version}: 四渠道 download 齐全，sha256/size 与 releases 制品一致，包内 plugin.json 版本一致`);
}

// Every catalog plugin (incl. pending-release) must have a staged package
// whose sha256/size/manifest match catalog — catalog never recommends a
// plugin that does not exist.
for (const entry of catalog.plugins) {
	const latest = entry.latest;
	const staged = join(rootDir, "releases", entry.id, `${entry.id}-${latest.version}.centfoxpkg`);
	assert.ok(existsSync(staged), `${entry.id}: staged package missing`);
	const bytes = readFileSync(staged);
	assert.equal(sha256(bytes), latest.sha256, `${entry.id} sha256 vs catalog`);
	assert.equal(statSync(staged).size, latest.size, `${entry.id} size vs catalog`);
	const manifest = JSON.parse(zipEntry(bytes, "plugin.json").toString("utf-8"));
	assert.equal(manifest.id, entry.id);
	assert.equal(manifest.version, latest.version, `${entry.id} plugin.json inside package`);
	ok(`${entry.id} ${latest.version} (${latest.status}): 制品存在且 sha256/size/manifest 与 catalog 一致`);
}

// --- install / upgrade / rollback / uninstall / reinstall -------------------
const sandbox = mkdtempSync(join(tmpdir(), "centfox-plugins-acceptance-"));
const installDir = join(sandbox, "installed", PLUGIN_ID);
const statePath = join(installDir, "state.json");

function installedState() {
	return existsSync(statePath) ? JSON.parse(readFileSync(statePath, "utf-8")) : null;
}

/** Mirror the client: fetch bytes, verify sha256+size, then install. */
function install(entry, action) {
	const pkgName = `${PLUGIN_ID}-${entry.version}.centfoxpkg`;
	const bytes = readFileSync(join(rootDir, "releases", PLUGIN_ID, pkgName));
	assert.equal(bytes.length, entry.size, `${action} ${entry.version} size`);
	assert.equal(sha256(bytes), entry.sha256, `${action} ${entry.version} sha256（校验不过拒绝安装）`);
	const manifest = JSON.parse(zipEntry(bytes, "plugin.json").toString("utf-8"));
	assert.equal(manifest.version, entry.version);
	rmSync(installDir, { recursive: true, force: true });
	cpSync(join(rootDir, "releases", PLUGIN_ID), installDir, {
		recursive: true,
		filter: (src) => src.endsWith(pkgName) || !src.endsWith(".centfoxpkg"),
	});
	writeFileSync(join(installDir, "plugin.json"), `${JSON.stringify(manifest, null, "\t")}\n`);
	writeFileSync(statePath, `${JSON.stringify({ id: PLUGIN_ID, version: entry.version, sha256: entry.sha256 })}\n`);
	const state = installedState();
	assert.equal(state.version, entry.version);
	assert.equal(state.sha256, entry.sha256);
	assert.equal(sha256(readFileSync(join(installDir, pkgName))), entry.sha256);
	ok(`${action} ${entry.version}：已装版本=${state.version}，sha256 校验通过`);
	return state;
}

try {
	assert.equal(installedState(), null);
	install(byVersion.get(OLD_VERSION), "安装");

	// Update discovery: latest newer than installed => update available.
	const current = installedState();
	assert.ok(compareSemver(plugin.latest.version, current.version) > 0, "应发现更新");
	ok(`发现更新：已装 ${current.version} < latest ${plugin.latest.version}`);

	install(plugin.latest, "升级到");
	assert.equal(compareSemver(plugin.latest.version, installedState().version), 0, "升级后无更新");

	install(byVersion.get(OLD_VERSION), "回滚到");

	rmSync(installDir, { recursive: true, force: true });
	assert.equal(installedState(), null);
	assert.ok(!existsSync(installDir));
	ok("卸载：安装目录与状态已清除");

	install(plugin.latest, "重装 latest");
} finally {
	rmSync(sandbox, { recursive: true, force: true });
}

// --- minimal valid GLB: matching + header parse -----------------------------
function buildGlb() {
	const gltf = {
		asset: { version: "2.0", generator: "centfox-plugins acceptance" },
		scene: 0,
		scenes: [{ nodes: [0] }],
		nodes: [{ name: "root" }],
	};
	let json = Buffer.from(JSON.stringify(gltf), "utf-8");
	const pad = (4 - (json.length % 4)) % 4;
	if (pad > 0) json = Buffer.concat([json, Buffer.alloc(pad, 0x20)]); // space padding
	const total = 12 + 8 + json.length;
	const buf = Buffer.alloc(total);
	buf.writeUInt32LE(0x46546c67, 0); // magic "glTF"
	buf.writeUInt32LE(2, 4); // GLB version
	buf.writeUInt32LE(total, 8); // total length
	buf.writeUInt32LE(json.length, 12); // JSON chunk length
	buf.writeUInt32LE(0x4e4f534a, 16); // chunk type "JSON"
	json.copy(buf, 20);
	return buf;
}

function parseGlb(buf) {
	assert.ok(buf.length >= 20, "GLB too short");
	assert.equal(buf.toString("ascii", 0, 4), "glTF", "GLB magic");
	assert.equal(buf.readUInt32LE(4), 2, "GLB version");
	assert.equal(buf.readUInt32LE(8), buf.length, "GLB declared length");
	const chunkLength = buf.readUInt32LE(12);
	assert.equal(buf.toString("ascii", 16, 20), "JSON", "first chunk must be JSON");
	assert.equal(20 + chunkLength, buf.length, "JSON chunk spans the rest");
	return JSON.parse(buf.subarray(20, 20 + chunkLength).toString("utf-8"));
}

/** Mirror client dynamic recommendation: match by extension and/or MIME. */
function matchPlugin(fileName, mimeType) {
	const ext = fileName.split(".").pop()?.toLowerCase();
	return (
		catalog.plugins.find(
			(p) => p.capabilities.extensions.includes(ext) || p.capabilities.mimeTypes.includes(mimeType),
		) ?? null
	);
}

const glb = buildGlb();
const parsed = parseGlb(glb);
assert.equal(parsed.asset.version, "2.0");
assert.equal(parsed.scenes[parsed.scene].nodes[0], 0);
ok(`GLB 文件头解析正确：magic=glTF, version=2, length=${glb.length}, JSON chunk asset.version=2.0`);

assert.equal(matchPlugin("sample.glb", "model/gltf-binary")?.id, PLUGIN_ID);
assert.equal(matchPlugin("SAMPLE.GLB", "application/octet-stream")?.id, PLUGIN_ID, "扩展名大小写不敏感");
assert.equal(matchPlugin("sample.bin", "model/gltf-binary")?.id, PLUGIN_ID, "MIME 亦可匹配");
assert.equal(matchPlugin("drawing.dwg", "application/octet-stream"), null, "无匹配诚实返回 null");
ok("扩展名/MIME 匹配：sample.glb + model/gltf-binary → model3d-viewer；dwg 无匹配");

console.log("\nPASS");
