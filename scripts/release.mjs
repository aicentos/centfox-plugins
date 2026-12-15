import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { changelogSection, loadPlugin, rootDir, run, sha256File } from "./lib/plugins.mjs";

/**
 * Local release preparation for one plugin. The actual publish runs in
 * GitHub Actions (.github/workflows/release-plugin.yml) on tag
 * `<id>-v<version>` — or via workflow_dispatch — which rebuilds, creates the
 * GitHub Release, and commits catalog.json + releases/ back to main.
 *
 * Usage:
 *   node scripts/release.mjs <id>            # validate + build + catalog + print tag steps
 *   node scripts/release.mjs <id> --tag      # also create and push the release tag
 */
const id = process.argv[2];
if (!id) throw new Error("usage: node scripts/release.mjs <plugin-id> [--tag]");
const { dir, manifest } = loadPlugin(id);
const tag = `${id}-v${manifest.version}`;

run("node", ["scripts/validate.mjs", id]);
run("node", ["scripts/test-plugin.mjs", id]);
run("node", ["scripts/build-plugin.mjs", id]);
run("node", ["scripts/generate-catalog.mjs"]);

const staged = join(rootDir, "releases", id, `${id}-${manifest.version}.centfoxpkg`);
const notes = changelogSection(dir, manifest.version);
const notesPath = join(rootDir, "artifacts", `${tag}-notes.md`);
run("mkdir", ["-p", join(rootDir, "artifacts")]);
writeFileSync(notesPath, `${notes}\n\nSHA-256: \`${sha256File(staged)}\`\n`);
console.log(`\n${tag} ready. Release notes: ${notesPath}`);
console.log("Commit catalog.json + releases/ first, then publish by tag:");
console.log(`  git tag ${tag} && git push origin main ${tag}`);

if (process.argv.includes("--tag")) {
	const dirty = execFileSync("git", ["status", "--porcelain"], { cwd: rootDir, encoding: "utf-8" }).trim();
	if (dirty) throw new Error("working tree dirty — commit catalog/releases before tagging");
	if (!existsSync(staged)) throw new Error(`staged package missing: ${staged}`);
	run("git", ["tag", tag]);
	run("git", ["push", "origin", "main", tag]);
	console.log(`✓ pushed ${tag} — release workflow will publish the GitHub Release`);
}
