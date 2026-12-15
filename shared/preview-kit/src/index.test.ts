import { describe, expect, it } from "vitest";
import { extensionOf, formatBytes, formatCount, isSupportedExtension, normalizeExtension } from "./index";

describe("normalizeExtension / extensionOf", () => {
	it("normalizes case and leading dot", () => {
		expect(normalizeExtension(".GLB")).toBe("glb");
		expect(extensionOf("a/b/Model.STL")).toBe("stl");
		expect(extensionOf("no-extension")).toBe("");
		expect(extensionOf(".hidden")).toBe("");
	});
	it("matches supported extensions", () => {
		expect(isSupportedExtension("x.glb", ["glb"])).toBe(true);
		expect(isSupportedExtension("x.dwg", ["glb"])).toBe(false);
	});
});

describe("formatBytes / formatCount", () => {
	it("formats sizes", () => {
		expect(formatBytes(0)).toBe("0 B");
		expect(formatBytes(2048)).toBe("2.0 KB");
		expect(formatBytes(5 * 1024 * 1024)).toBe("5.0 MB");
		expect(formatBytes(Number.NaN)).toBe("0 B");
	});
	it("formats counts", () => {
		expect(formatCount(1234)).toBe("1,234");
	});
});
