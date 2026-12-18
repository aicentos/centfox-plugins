import type { Layer } from "ag-psd";

export const PSD_EXTENSIONS = ["psd"] as const;
export const PSD_MIME_TYPES = ["image/vnd.adobe.photoshop"] as const;
/** Refuse absurd inputs instead of freezing the host renderer. */
export const MAX_PSD_BYTES = 256 * 1024 * 1024;

export interface FlatLayer {
	name: string;
	depth: number;
	hidden: boolean;
	isGroup: boolean;
	width: number;
	height: number;
	opacity: number | null;
}

/** Depth-first layer list for display; groups keep their children nested by depth. */
export function flattenLayers(layers: readonly Layer[] | undefined, depth = 0): FlatLayer[] {
	if (!layers) return [];
	const out: FlatLayer[] = [];
	for (const layer of layers) {
		const isGroup = Array.isArray(layer.children);
		out.push({
			name: layer.name?.trim() || "(unnamed)",
			depth,
			hidden: layer.hidden === true,
			isGroup,
			width: Math.max(0, (layer.right ?? 0) - (layer.left ?? 0)),
			height: Math.max(0, (layer.bottom ?? 0) - (layer.top ?? 0)),
			opacity: typeof layer.opacity === "number" ? layer.opacity : null,
		});
		if (isGroup) out.push(...flattenLayers(layer.children, depth + 1));
	}
	return out;
}

export function isPsdHeader(bytes: Uint8Array): boolean {
	// PSD signature "8BPS".
	return bytes.length >= 4 && bytes[0] === 0x38 && bytes[1] === 0x42 && bytes[2] === 0x50 && bytes[3] === 0x53;
}
