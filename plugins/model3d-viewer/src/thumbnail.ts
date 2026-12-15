import type { PluginPreviewFile } from "@centfox-org/plugin-sdk";
import { disposeObject, loadModel, loadThree } from "./loadModel";
import { fitDistance, modelFormat } from "./model";

const cache = new Map<string, string>();
const MAX_CACHE = 32;
const MAX_THUMBNAIL_BYTES = 64 * 1024 * 1024;

/**
 * Offscreen one-shot render for file lists. Heavy (three.js) code is behind
 * this module's dynamic import from the plugin entry; results are cached by
 * path+size and every GPU resource is released before returning.
 */
export async function renderModelThumbnail(
	file: PluginPreviewFile,
	width: number,
	height: number,
): Promise<string | null> {
	const format = modelFormat(file.extension);
	if (!format || file.size > MAX_THUMBNAIL_BYTES) return null;
	const key = `${file.path ?? file.name}:${file.size}:${width}x${height}`;
	const hit = cache.get(key);
	if (hit) return hit;
	try {
		const [THREE, bytes] = await Promise.all([loadThree(), file.readBytes({ maxBytes: MAX_THUMBNAIL_BYTES })]);
		const loaded = await loadModel(format, bytes);
		const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
		try {
			const w = Math.max(32, Math.min(512, Math.round(width) || 256));
			const h = Math.max(32, Math.min(512, Math.round(height) || 256));
			renderer.setSize(w, h, false);
			const scene = new THREE.Scene();
			scene.background = new THREE.Color(0x18181b);
			scene.add(new THREE.HemisphereLight(0xffffff, 0x334155, 1.1));
			const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
			keyLight.position.set(5, 8, 6);
			scene.add(keyLight);
			loaded.object.position.sub(loaded.center);
			scene.add(loaded.object);
			const camera = new THREE.PerspectiveCamera(45, w / h, 0.01, 100000);
			const dist = fitDistance(loaded.radius, camera.fov, camera.aspect);
			camera.position.set(dist * 0.7, dist * 0.5, dist * 0.7);
			camera.lookAt(0, 0, 0);
			renderer.render(scene, camera);
			const dataUrl = renderer.domElement.toDataURL("image/png");
			if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value as string);
			cache.set(key, dataUrl);
			return dataUrl;
		} finally {
			disposeObject(loaded.object);
			renderer.dispose();
			renderer.forceContextLoss();
		}
	} catch {
		return null;
	}
}
