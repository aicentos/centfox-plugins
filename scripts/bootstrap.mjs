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
 * then installs this repo's dependencies. Once the SDK is published, delete
 * the overrides and this script becomes a plain `bun install`.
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
		run("bun", ["install"], mainDir);
		run(
			"bun",
			["x", "turbo", "run", "build", "--filter=@centfox-org/plugin-sdk", "--filter=@centfox-org/plugin-vite"],
			mainDir,
		);
	} else {
		console.error(`✗ SDK build artifacts missing in .centfox-main: ${missing.join(", ")}`);
		console.error("  Re-run with --build-sdk, or build them in the main repo first.");
		process.exit(1);
	}
}
run("bun", ["install"]);
console.log("✓ bootstrap complete — try: bun run list && bun run build model3d-viewer");
