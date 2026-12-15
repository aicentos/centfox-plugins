import { resolveIds, validatePlugin } from "./lib/plugins.mjs";

const ids = resolveIds(process.argv.slice(2));
let failed = false;
for (const id of ids) {
	const errors = validatePlugin(id);
	if (errors.length > 0) {
		failed = true;
		for (const e of errors) console.error(`✗ ${e}`);
	} else {
		console.log(`✓ ${id}`);
	}
}
process.exit(failed ? 1 : 0);
