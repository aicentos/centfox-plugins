import { listPluginIds, loadPlugin } from "./lib/plugins.mjs";

for (const id of listPluginIds()) {
	const { manifest, pkg } = loadPlugin(id);
	const exts = pkg.centfox?.catalog?.extensions?.join(", ") ?? "-";
	console.log(`${id}\t${manifest.version}\tapi ${manifest.pluginApiVersion}\t${exts}`);
}
