import { describe, expect, it } from "vitest";
import {
	cameraStateToCustom,
	createFrameTimer,
	describeModelForAgent,
	detachCanvas,
	fitDistance,
	formatBytes,
	formatModelSize,
	isResetViewKey,
	modelFormat,
	mountCanvasOnce,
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

describe("isResetViewKey", () => {
	it("accepts plain R / 0", () => {
		expect(isResetViewKey({ key: "r" })).toBe(true);
		expect(isResetViewKey({ key: "R" })).toBe(true);
		expect(isResetViewKey({ key: "0" })).toBe(true);
	});
	it("ignores modified keys and other keys", () => {
		expect(isResetViewKey({ key: "r", ctrlKey: true })).toBe(false);
		expect(isResetViewKey({ key: "r", metaKey: true })).toBe(false);
		expect(isResetViewKey({ key: "r", altKey: true })).toBe(false);
		expect(isResetViewKey({ key: "f" })).toBe(false);
	});
});

describe("formatModelSize", () => {
	it("formats bounding-box dimensions", () => {
		expect(formatModelSize({ x: 1, y: 2, z: 0.5 })).toBe("1 × 2 × 0.5");
		expect(formatModelSize({ x: 1.23456, y: 0, z: 10 })).toBe("1.235 × 0 × 10");
	});
});

// Minimal fake DOM node mimicking browser parentNode/removeChild semantics:
// removeChild throws NotFoundError when the node is not a child — the exact
// failure seen on device when React and Three.js fought over the container.
class FakeNode {
	parentNode: FakeNode | null = null;
	children: FakeNode[] = [];
	appendChild(child: FakeNode): FakeNode {
		child.parentNode?.removeChild(child);
		child.parentNode = this;
		this.children.push(child);
		return child;
	}
	removeChild(child: FakeNode): FakeNode {
		const index = this.children.indexOf(child);
		if (index < 0) throw new Error("Failed to execute 'removeChild': node is not a child");
		this.children.splice(index, 1);
		child.parentNode = null;
		return child;
	}
}

describe("canvas host ownership (removeChild regression)", () => {
	it("mounts the canvas exactly once into the dedicated host", () => {
		const host = new FakeNode();
		const canvas = new FakeNode();
		expect(mountCanvasOnce(host, canvas)).toBe(true);
		expect(mountCanvasOnce(host, canvas)).toBe(false);
		expect(host.children).toEqual([canvas]);
	});
	it("detach is idempotent and safe after external removal", () => {
		const host = new FakeNode();
		const canvas = new FakeNode();
		mountCanvasOnce(host, canvas);
		expect(detachCanvas(canvas)).toBe(true);
		expect(detachCanvas(canvas)).toBe(false);
		mountCanvasOnce(host, canvas);
		host.removeChild(canvas); // e.g. host torn down first
		expect(() => detachCanvas(canvas)).not.toThrow();
	});
	it("survives StrictMode-style mount -> cleanup -> remount", () => {
		const host = new FakeNode();
		const first = new FakeNode();
		mountCanvasOnce(host, first);
		detachCanvas(first);
		const second = new FakeNode();
		mountCanvasOnce(host, second);
		expect(host.children).toEqual([second]);
		detachCanvas(second);
		expect(host.children).toEqual([]);
	});
	it("moving a canvas between hosts detaches from the old parent first", () => {
		const a = new FakeNode();
		const b = new FakeNode();
		const canvas = new FakeNode();
		mountCanvasOnce(a, canvas);
		mountCanvasOnce(b, canvas);
		expect(a.children).toEqual([]);
		expect(b.children).toEqual([canvas]);
	});
});

describe("createFrameTimer (THREE.Clock replacement)", () => {
	it("returns 0 first, then elapsed seconds, clamped", () => {
		const timer = createFrameTimer(() => 0);
		expect(timer.delta(1000)).toBe(0);
		expect(timer.delta(1016)).toBeCloseTo(0.016);
		expect(timer.delta(60_000)).toBe(0.1);
		expect(timer.delta(59_000)).toBe(0);
	});
});
