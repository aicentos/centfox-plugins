import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileSize, loadPlugin, resolveIds, rootDir, run, sha256File, zipEntries } from "./lib/plugins.mjs";

/** Build + verify package contents + print checksum (release artifact check). */
for (const id of resolveIds(process.argv.slice(2))) {
	run("node", ["scripts/build-plugin.mjs", id]);
	const { manifest } = loadPlugin(id);
	const staged = join(rootDir, "releases", id, `${id}-${manifest.version}.centfoxpkg`);
	if (!existsSync(staged)) throw new Error(`${id}: staged package missing at releases/${id}/`);
	const entries = zipEntries(staged);
	console.log(`${id}: ${entries.length} entries`);
	for (const e of entries) console.log(`  ${e}`);
	console.log(`${id}: ${fileSize(staged)} bytes  sha256:${sha256File(staged)}`);
}
