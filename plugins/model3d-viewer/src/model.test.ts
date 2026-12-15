import { describe, expect, it } from "vitest";
import {
	cameraStateToCustom,
	describeModelForAgent,
	fitDistance,
	formatBytes,
	modelFormat,
	parseCameraState,
} from "./model";

describe("modelFormat", () => {
	it("accepts supported formats case-insensitively", () => {
		expect(modelFormat("glb")).toBe("glb");
		expect(modelFormat(".GLTF")).toBe("gltf");
		expect(modelFormat("obj")).toBe("obj");
		expect(modelFormat("stl")).toBe("stl");
		expect(modelFormat("fbx")).toBe("fbx");
		expect(modelFormat("ply")).toBe("ply");
	});
	it("rejects unsupported formats", () => {
		expect(modelFormat("dwg")).toBeNull();
		expect(modelFormat("")).toBeNull();
	});
});

describe("camera state", () => {
	it("round-trips through view-state custom", () => {
		const state = { position: [1, 2, 3] as [number, number, number], target: [0, 0, 0] as [number, number, number] };
		expect(parseCameraState(cameraStateToCustom(state))).toEqual(state);
	});
	it("rejects malformed persisted state", () => {
		expect(parseCameraState(undefined)).toBeNull();
		expect(parseCameraState({ model3dCamera: { position: [1, 2], target: [0, 0, 0] } })).toBeNull();
		expect(parseCameraState({ model3dCamera: { position: [1, 2, Number.NaN], target: [0, 0, 0] } })).toBeNull();
	});
});

describe("fitDistance", () => {
	it("fits the sphere with headroom and handles degenerate radius", () => {
		expect(fitDistance(1, 45, 1)).toBeGreaterThan(2);
		expect(fitDistance(0, 45, 1)).toBeGreaterThan(0);
		// Narrow aspect needs more distance.
		expect(fitDistance(1, 45, 0.5)).toBeGreaterThan(fitDistance(1, 45, 2));
	});
});

describe("describeModelForAgent", () => {
	it("includes format, counts, animations and camera", () => {
		const text = describeModelForAgent(
			"robot.glb",
			{
				format: "glb",
				meshes: 3,
				vertices: 1234,
				triangles: 2000,
				materials: 2,
				textures: 1,
				animations: ["walk"],
				size: { x: 1, y: 2, z: 0.5 },
			},
			{ position: [3, 2, 5], target: [0, 1, 0] },
		);
		expect(text).toContain("robot.glb (GLB)");
		expect(text).toContain("1,234");
		expect(text).toContain("walk");
		expect(text).toContain("Camera position: [3, 2, 5]");
	});
});

describe("formatBytes", () => {
	it("formats sizes", () => {
		expect(formatBytes(0)).toBe("0 B");
		expect(formatBytes(2048)).toBe("2.0 KB");
	});
});
