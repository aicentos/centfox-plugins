/**
 * Three.js model loading. Everything here is behind dynamic import() from the
 * preview component / thumbnail provider, so three.js and its loaders land in
 * their own chunk and load only when a 3D file is first previewed.
 */
import type * as THREE from "three";
import type { Model3dFormat, ModelInfo } from "./model";

export interface LoadedModel {
	object: THREE.Object3D;
	animations: THREE.AnimationClip[];
	info: ModelInfo;
	/** Bounding sphere of the (uncentered) model. */
	center: THREE.Vector3;
	radius: number;
}

type ThreeModule = typeof THREE;

let threePromise: Promise<ThreeModule> | null = null;
export function loadThree(): Promise<ThreeModule> {
	threePromise ??= import("three");
	return threePromise;
}

async function parseModel(
	THREE: ThreeModule,
	format: Model3dFormat,
	bytes: ArrayBuffer,
): Promise<{ object: THREE.Object3D; animations: THREE.AnimationClip[] }> {
	switch (format) {
		case "glb":
		case "gltf": {
			const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
			const gltf = await new GLTFLoader().parseAsync(bytes, "");
			return { object: gltf.scene, animations: gltf.animations ?? [] };
		}
		case "obj": {
			const { OBJLoader } = await import("three/addons/loaders/OBJLoader.js");
			const text = new TextDecoder().decode(bytes);
			return { object: new OBJLoader().parse(text), animations: [] };
		}
		case "stl": {
			const { STLLoader } = await import("three/addons/loaders/STLLoader.js");
			const geometry = new STLLoader().parse(bytes);
			geometry.computeVertexNormals();
			const mesh = new THREE.Mesh(
				geometry,
				new THREE.MeshStandardMaterial({ color: 0x9ca3af, metalness: 0.1, roughness: 0.6 }),
			);
			return { object: mesh, animations: [] };
		}
		case "ply": {
			const { PLYLoader } = await import("three/addons/loaders/PLYLoader.js");
			const geometry = new PLYLoader().parse(bytes);
			geometry.computeVertexNormals();
			const hasColor = geometry.hasAttribute("color");
			const mesh = new THREE.Mesh(
				geometry,
				new THREE.MeshStandardMaterial({
					color: hasColor ? 0xffffff : 0x9ca3af,
					vertexColors: hasColor,
					metalness: 0.1,
					roughness: 0.6,
				}),
			);
			return { object: mesh, animations: [] };
		}
		case "fbx": {
			const { FBXLoader } = await import("three/addons/loaders/FBXLoader.js");
			const group = new FBXLoader().parse(bytes, "");
			return { object: group, animations: group.animations ?? [] };
		}
	}
}

function collectInfo(
	THREE: ThreeModule,
	format: Model3dFormat,
	object: THREE.Object3D,
	animations: THREE.AnimationClip[],
): { info: ModelInfo; center: THREE.Vector3; radius: number } {
	let meshes = 0;
	let vertices = 0;
	let triangles = 0;
	const materials = new Set<THREE.Material>();
	const textures = new Set<THREE.Texture>();
	object.traverse((node) => {
		const mesh = node as THREE.Mesh;
		if (!mesh.isMesh) return;
		meshes += 1;
		const geometry = mesh.geometry as THREE.BufferGeometry | undefined;
		if (geometry) {
			const position = geometry.getAttribute("position");
			if (position) vertices += position.count;
			const index = geometry.getIndex();
			triangles += Math.floor((index ? index.count : (position?.count ?? 0)) / 3);
		}
		const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
		for (const material of mats) {
			if (!material) continue;
			materials.add(material);
			for (const value of Object.values(material)) {
				if ((value as THREE.Texture | undefined)?.isTexture) textures.add(value as THREE.Texture);
			}
		}
	});
	const box = new THREE.Box3().setFromObject(object);
	const size = box.isEmpty() ? new THREE.Vector3() : box.getSize(new THREE.Vector3());
	const center = box.isEmpty() ? new THREE.Vector3() : box.getCenter(new THREE.Vector3());
	const radius = Math.max(size.x, size.y, size.z) / 2 || 1;
	return {
		info: {
			format,
			meshes,
			vertices,
			triangles,
			materials: materials.size,
			textures: textures.size,
			animations: animations.map((clip) => clip.name || "animation"),
			size: { x: size.x, y: size.y, z: size.z },
		},
		center,
		radius,
	};
}

export async function loadModel(format: Model3dFormat, bytes: ArrayBuffer): Promise<LoadedModel> {
	const THREE = await loadThree();
	const { object, animations } = await parseModel(THREE, format, bytes);
	const { info, center, radius } = collectInfo(THREE, format, object, animations);
	return { object, animations, info, center, radius };
}

/** Release GPU resources (geometries, materials, textures) under a subtree. */
export function disposeObject(object: THREE.Object3D): void {
	object.traverse((node) => {
		const mesh = node as THREE.Mesh;
		if (mesh.isMesh) mesh.geometry?.dispose();
		const material = (node as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
		const mats = Array.isArray(material) ? material : material ? [material] : [];
		for (const mat of mats) {
			for (const value of Object.values(mat)) {
				if ((value as THREE.Texture | undefined)?.isTexture) {
					(value as THREE.Texture).dispose();
				}
			}
			mat.dispose();
		}
	});
}
