import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { listPluginIds, rootDir } from "./lib/plugins.mjs";

/**
 * Map a git diff to affected plugins for CI matrix builds.
 * - plugins/<id>/**            -> that plugin
 * - shared/**, scripts/**, root package.json / biome.json, workflows -> all
 * - docs/**, templates/**, README, catalog.json, releases/** -> none
 * Usage: node scripts/changed-plugins.mjs [--base <sha>] [--json] [--github-output]
 * Without --base (or with an all-zero base) every plugin is selected.
 */
const args = process.argv.slice(2);
const baseIdx = args.indexOf("--base");
const base = baseIdx >= 0 ? args[baseIdx + 1] : null;
const all = listPluginIds();

let selected;
if (!base || /^0+$/.test(base)) {
	selected = all;
} else {
	let files = [];
	try {
		files = execFileSync("git", ["diff", "--name-only", `${base}...HEAD`], { cwd: rootDir, encoding: "utf-8" })
			.split("\n")
			.filter(Boolean);
	} catch {
		files = execFileSync("git", ["diff", "--name-only", base, "HEAD"], { cwd: rootDir, encoding: "utf-8" })
			.split("\n")
			.filter(Boolean);
	}
	const hit = new Set();
	let everything = false;
	for (const file of files) {
		const pluginMatch = file.match(/^plugins\/([^/]+)\//);
		if (pluginMatch && all.includes(pluginMatch[1])) hit.add(pluginMatch[1]);
		else if (
			file.startsWith("shared/") ||
			file.startsWith("scripts/") ||
			file.startsWith(".github/workflows/") ||
			["package.json", "bun.lock", "biome.json"].includes(file)
		)
			everything = true;
	}
	selected = everything ? all : all.filter((id) => hit.has(id));
}

if (args.includes("--github-output") && process.env.GITHUB_OUTPUT) {
	appendFileSync(process.env.GITHUB_OUTPUT, `plugins=${JSON.stringify(selected)}\n`);
	appendFileSync(process.env.GITHUB_OUTPUT, `any=${selected.length > 0}\n`);
}
console.log(args.includes("--json") ? JSON.stringify(selected) : selected.join("\n"));
