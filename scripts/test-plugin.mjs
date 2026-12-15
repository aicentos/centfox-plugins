import { loadPlugin, resolveIds, run } from "./lib/plugins.mjs";

/** Typecheck + unit tests per plugin (shared packages included via --all-shared). */
const args = process.argv.slice(2);
if (args.includes("--shared")) {
	run("bun", ["run", "check"], new URL("../shared/preview-kit", import.meta.url).pathname);
	run("bun", ["run", "test"], new URL("../shared/preview-kit", import.meta.url).pathname);
}
for (const id of resolveIds(args)) {
	const { dir, pkg } = loadPlugin(id);
	run("bun", ["run", "check"], dir);
	if (pkg.scripts?.test) run("bun", ["run", "test"], dir);
	else console.log(`- ${id}: no test script, skipped`);
}
