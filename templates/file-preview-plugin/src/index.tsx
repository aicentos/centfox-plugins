import { definePlugin } from "@centfox-org/plugin-sdk";
import "./style.css";

/**
 * Lightweight entry: keep heavy parsers/renderers behind loadComponent so
 * plugin activation stays free until a matching file is first previewed.
 * Declare only capabilities the component really implements.
 */
export default definePlugin({
	activate(ctx) {
		ctx.ui.registerFilePreview({
			id: "__PLUGIN_ID__",
			label: "%plugin.name%",
			extensions: __EXTENSIONS_JSON__,
			priority: 10,
			capabilities: {
				fullscreen: true,
				download: true,
				externalOpen: true,
			},
			loadComponent: () => import("./Preview"),
		});
	},
});
