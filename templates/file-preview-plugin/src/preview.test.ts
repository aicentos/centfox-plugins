import { isSupportedExtension } from "@centfox-plugins/preview-kit";
import { describe, expect, it } from "vitest";

// Replace with tests for this plugin's real parsing/rendering logic.
describe("__PLUGIN_ID__ extensions", () => {
	it("matches declared extensions case-insensitively", () => {
		for (const ext of __EXTENSIONS_JSON__) {
			expect(isSupportedExtension(`file.${ext.toUpperCase()}`, __EXTENSIONS_JSON__)).toBe(true);
		}
		expect(isSupportedExtension("file.unknown", __EXTENSIONS_JSON__)).toBe(false);
	});
});
