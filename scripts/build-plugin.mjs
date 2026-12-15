import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import {
	fileSize,
	loadPlugin,
	resolveIds,
	rootDir,
	run,
	sha256File,
	validatePlugin,
	zipEntries,
} from "./lib/plugins.mjs";

/**
 * Build plugin(s) and stage the .centfoxpkg into releases/<id>/ so the
 * catalog dual sources (jsDelivr + raw) can serve it from main.
 * Usage: node scripts/build-plugin.mjs [id ...] [--no-copy]
 */
const args = process.argv.slice(2);
const ids = resolveIds(args);
for (const id of ids) {
	const errors = validatePlugin(id);
	if (errors.length > 0) throw new Error(errors.join("\n"));
	const { dir, manifest } = loadPlugin(id);
	run("bun", ["run", "build"], dir);
	const pkgName = `${id}-${manifest.version}.centfoxpkg`;
	const built = join(dir, "release", pkgName);
	if (!existsSync(built)) throw new Error(`${id}: build did not produce release/${pkgName}`);
	const entries = zipEntries(built);
	for (const required of ["plugin.json", "dist/mf-manifest.json"]) {
		if (!entries.includes(required)) throw new Error(`${id}: package missing ${required}`);
	}
	if (!args.includes("--no-copy")) {
		const destDir = join(rootDir, "releases", id);
		mkdirSync(destDir, { recursive: true });
		copyFileSync(built, join(destDir, pkgName));
	}
	console.log(`✓ ${id} ${manifest.version}  ${fileSize(built)} bytes  sha256:${sha256File(built)}`);
}
