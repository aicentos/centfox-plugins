import { definePlugin } from "@centfox-org/plugin-sdk";
import { MODEL3D_EXTENSIONS, MODEL3D_MIME_TYPES } from "./model";
import "./style.css";

/**
 * Lightweight entry: three.js and the format loaders load only when a 3D
 * file is first previewed (loadComponent) or thumbnailed.
 */
export default definePlugin({
	activate(ctx) {
		ctx.ui.registerFilePreview({
			id: "model3d",
			label: "%plugin.name%",
			extensions: [...MODEL3D_EXTENSIONS],
			mimeTypes: MODEL3D_MIME_TYPES,
			priority: 10,
			capabilities: {
				fullscreen: true,
				download: true,
				copy: true,
				externalOpen: true,
				zoom: true,
				thumbnail: true,
				viewState: true,
				imageRegion: true,
				selection: true,
			},
			viewState: true,
			selection: true,
			loadComponent: () => import("./ModelPreview"),
			thumbnail: async (file, request) => {
				const { renderModelThumbnail } = await import("./thumbnail");
				return renderModelThumbnail(file, request.width, request.height);
			},
		});
	},
});
