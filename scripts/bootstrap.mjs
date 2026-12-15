import { existsSync, lstatSync, symlinkSync } from "node:fs";
import { join, resolve } from "node:path";
import { rootDir, run } from "./lib/plugins.mjs";

/**
 * Prepare local development.
 *
 * @centfox-org/plugin-sdk / plugin-vite / ui are not on npm yet (verified
 * 404 on 2026-12-15), so root package.json `overrides` point them at a
 * main-repo checkout in .centfox-main/. This script creates that checkout
 * (symlink to a sibling ../centfox or $CENTFOX_REPO, else a shallow clone),
 * then installs this repo's dependencies. This is the self-contained route:
 * no npm registry dependency for @centfox-org/* (CI checks out the main
 * repo and builds the full SDK chain incl. capability-sdk, then links it
 * via overrides). Note: bun 1.3.14 regenerates a duplicate lockfile key
 * for plugin-vite's plugin-sdk dep; bun.lock is hand-deduped so CI can
 * install --frozen-lockfile — re-dedupe after any non-frozen install.
 *
 * Usage: node scripts/bootstrap.mjs [--build-sdk]
 */
const mainDir = join(rootDir, ".centfox-main");
if (!existsSync(mainDir)) {
	const candidates = [process.env.CENTFOX_REPO, resolve(rootDir, "..", "centfox")].filter(Boolean);
	const local = candidates.find((p) => existsSync(join(p, "packages", "plugins", "plugin-sdk")));
	if (local) {
		symlinkSync(local, mainDir, "junction");
		console.log(`✓ .centfox-main -> ${local}`);
	} else {
		run("git", ["clone", "--depth", "1", "--branch", "centfox", "https://github.com/aicentos/centfox.git", mainDir]);
	}
} else if (lstatSync(mainDir).isSymbolicLink()) {
	console.log("✓ .centfox-main symlink present");
}

const distChecks = [
	"packages/plugins/plugin-sdk/dist/index.js",
	"packages/plugins/plugin-vite/dist/index.js",
	"packages/capability-sdk/dist/index.js",
];
const missing = distChecks.filter((p) => !existsSync(join(mainDir, p)));
if (missing.length > 0) {
	if (process.argv.includes("--build-sdk")) {
		run("bun", ["install", "--ignore-scripts"], mainDir);
		run(
			"./node_modules/.bin/turbo",
			["run", "build", "--filter=@centfox-org/capability-sdk", "--filter=@centfox-org/plugin-sdk", "--filter=@centfox-org/plugin-vite", "--filter=@centfox-org/ui"],
			mainDir,
		);
	} else {
		console.error(`✗ SDK build artifacts missing in .centfox-main: ${missing.join(", ")}`);
		console.error("  Re-run with --build-sdk, or build them in the main repo first.");
		process.exit(1);
	}
}
run("bun", process.env.CI ? ["install", "--frozen-lockfile"] : ["install"]);
console.log("✓ bootstrap complete — try: bun run list && bun run build model3d-viewer");
