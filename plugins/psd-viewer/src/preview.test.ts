import { describe, expect, it } from "vitest";
import { flattenLayers, isPsdHeader } from "./psd";

describe("psd-viewer", () => {
	it("recognizes the 8BPS signature only", () => {
		expect(isPsdHeader(new Uint8Array([0x38, 0x42, 0x50, 0x53, 0, 1]))).toBe(true);
		expect(isPsdHeader(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe(false);
		expect(isPsdHeader(new Uint8Array([]))).toBe(false);
	});

	it("flattens groups with depth, size and hidden state", () => {
		const layers = flattenLayers([
			{ name: "背景", left: 0, top: 0, right: 800, bottom: 600 },
			{
				name: "组",
				children: [{ name: "隐藏层", hidden: true, left: 10, top: 10, right: 110, bottom: 60, opacity: 0.5 }],
			},
			{},
		]);
		expect(layers.map((l) => [l.name, l.depth, l.isGroup])).toEqual([
			["背景", 0, false],
			["组", 0, true],
			["隐藏层", 1, false],
			["(unnamed)", 0, false],
		]);
		expect(layers[0]).toMatchObject({ width: 800, height: 600, hidden: false });
		expect(layers[2]).toMatchObject({ width: 100, height: 50, hidden: true, opacity: 0.5 });
		expect(flattenLayers(undefined)).toEqual([]);
	});
});
