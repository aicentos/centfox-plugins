import { formatCount } from "@centfox-plugins/preview-kit";

/** Pure helpers for the 3D model preview (no three.js import — unit-testable). */

export const MODEL3D_EXTENSIONS = ["glb", "gltf", "obj", "stl", "fbx", "ply"] as const;
export type Model3dFormat = (typeof MODEL3D_EXTENSIONS)[number];

export const MODEL3D_MIME_TYPES = [
	"model/gltf-binary",
	"model/gltf+json",
	"model/obj",
	"model/stl",
	"application/sla",
	"model/vnd.ply",
];

export function modelFormat(extension: string): Model3dFormat | null {
	const ext = extension.trim().toLowerCase().replace(/^\./, "");
	return (MODEL3D_EXTENSIONS as readonly string[]).includes(ext) ? (ext as Model3dFormat) : null;
}

export interface ModelInfo {
	format: string;
	meshes: number;
	vertices: number;
	triangles: number;
	materials: number;
	textures: number;
	animations: string[];
	/** Bounding-box size in model units. */
	size: { x: number; y: number; z: number };
}

export interface CameraState {
	position: [number, number, number];
	target: [number, number, number];
}

function isVec3(value: unknown): value is [number, number, number] {
	return Array.isArray(value) && value.length === 3 && value.every((n) => typeof n === "number" && Number.isFinite(n));
}

/** Parse a persisted camera state from host view-state `custom`; null if invalid. */
export function parseCameraState(custom: Record<string, unknown> | undefined): CameraState | null {
	const raw = custom?.model3dCamera;
	if (!raw || typeof raw !== "object") return null;
	const { position, target } = raw as Record<string, unknown>;
	if (!isVec3(position) || !isVec3(target)) return null;
	return { position, target };
}

export function cameraStateToCustom(state: CameraState): Record<string, unknown> {
	return { model3dCamera: { position: state.position, target: state.target } };
}

/**
 * Distance at which a sphere of `radius` fits the vertical field of view,
 * with headroom. Guards degenerate (zero-size) models.
 */
export function fitDistance(radius: number, fovDeg: number, aspect: number): number {
	const safeRadius = Number.isFinite(radius) && radius > 0 ? radius : 1;
	const vFov = (Math.max(1, Math.min(179, fovDeg)) * Math.PI) / 180;
	const hFov = 2 * Math.atan(Math.tan(vFov / 2) * Math.max(0.1, aspect));
	const fit = Math.min(vFov, hFov);
	return (safeRadius / Math.sin(fit / 2)) * 1.05;
}

export { formatBytes } from "@centfox-plugins/preview-kit";
export { formatCount };

/** Human-readable model summary sent to the Agent with the current view. */
export function describeModelForAgent(fileName: string, info: ModelInfo, camera: CameraState): string {
	const fmt = (v: number) => Math.round(v * 1000) / 1000;
	const lines = [
		`3D model preview: ${fileName} (${info.format.toUpperCase()})`,
		`Meshes: ${info.meshes}, vertices: ${formatCount(info.vertices)}, triangles: ${formatCount(info.triangles)}, materials: ${info.materials}, textures: ${info.textures}`,
		`Bounding box: ${fmt(info.size.x)} × ${fmt(info.size.y)} × ${fmt(info.size.z)}`,
	];
	if (info.animations.length > 0) lines.push(`Animations: ${info.animations.join(", ")}`);
	lines.push(
		`Camera position: [${camera.position.map(fmt).join(", ")}], target: [${camera.target.map(fmt).join(", ")}]`,
		"The attached image-region is the full current viewport screenshot framing.",
	);
	return lines.join("\n");
}
