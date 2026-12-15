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

/**
 * Keyboard shortcut for resetting the view: plain `R` or `0`, no modifiers
 * (so browser/OS shortcuts like Ctrl+R keep working). Callers additionally
 * ignore events originating from editable elements.
 */
export function isResetViewKey(event: {
	key: string;
	ctrlKey?: boolean;
	metaKey?: boolean;
	altKey?: boolean;
}): boolean {
	if (event.ctrlKey || event.metaKey || event.altKey) return false;
	const key = event.key.toLowerCase();
	return key === "r" || key === "0";
}

/** Compact bounding-box size for the info bar, e.g. `1 × 2 × 0.5`. */
export function formatModelSize(size: { x: number; y: number; z: number }): string {
	const fmt = (v: number) => String(Math.round(v * 1000) / 1000);
	return `${fmt(size.x)} × ${fmt(size.y)} × ${fmt(size.z)}`;
}

/**
 * Canvas DOM ownership helpers.
 *
 * React owns the preview container and its loading/error overlays; the
 * Three.js canvas must live in a dedicated ref host element that React
 * renders no children into. Never `replaceChildren()` a React-managed
 * node — that deletes React's overlay nodes behind its back and the next
 * render/unmount throws `Failed to execute 'removeChild'`. Mount the
 * canvas exactly once into the host, and detach it only while it is
 * still parented (idempotent, StrictMode double-mount safe).
 */
export interface CanvasNodeLike {
	parentNode: { removeChild(child: CanvasNodeLike): unknown } | null;
}

export interface CanvasHostLike {
	appendChild(child: CanvasNodeLike): unknown;
}

/** Append `canvas` to `host` unless already there. Returns true if appended. */
export function mountCanvasOnce(host: CanvasHostLike, canvas: CanvasNodeLike): boolean {
	if (canvas.parentNode === (host as unknown)) return false;
	detachCanvas(canvas);
	host.appendChild(canvas);
	return true;
}

/** Remove `canvas` from its parent if it has one. Safe to call repeatedly. */
export function detachCanvas(canvas: CanvasNodeLike): boolean {
	const parent = canvas.parentNode;
	if (!parent) return false;
	parent.removeChild(canvas);
	return true;
}

/**
 * Self-managed frame timer replacing the deprecated THREE.Clock.
 * `delta()` returns seconds since the previous call (0 on the first),
 * clamped so a backgrounded tab does not jump animations forward.
 */
export interface FrameTimer {
	delta(nowMs?: number): number;
}

export function createFrameTimer(now: () => number = () => performance.now(), maxDeltaSeconds = 0.1): FrameTimer {
	let last: number | null = null;
	return {
		delta(nowMs: number = now()): number {
			if (last === null) {
				last = nowMs;
				return 0;
			}
			const seconds = Math.max(0, (nowMs - last) / 1000);
			last = nowMs;
			return Math.min(seconds, maxDeltaSeconds);
		},
	};
}
