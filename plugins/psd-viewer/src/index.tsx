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
			id: "psd-viewer",
			label: "%plugin.name%",
			extensions: ["psd"],
			mimeTypes: ["image/vnd.adobe.photoshop"],
			priority: 10,
			capabilities: {
				fullscreen: true,
				zoom: true,
				download: true,
				externalOpen: true,
			},
			loadComponent: () => import("./Preview"),
		});
	},
});
