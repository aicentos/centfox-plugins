import type { PluginFilePreviewProps } from "@centfox-org/plugin-sdk";
import { useTranslation } from "@centfox-org/plugin-sdk";
import { Button } from "@centfox-org/ui";
import type { JSX } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import type * as THREE from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { disposeObject, loadModel, loadThree } from "./loadModel";
import {
	type CameraState,
	cameraStateToCustom,
	createFrameTimer,
	describeModelForAgent,
	detachCanvas,
	type FrameTimer,
	fitDistance,
	formatBytes,
	formatCount,
	formatModelSize,
	isResetViewKey,
	type ModelInfo,
	modelFormat,
	mountCanvasOnce,
	parseCameraState,
} from "./model";

type LoadState = { status: "loading" } | { status: "error"; message: string } | { status: "loaded"; info: ModelInfo };

interface SceneRefs {
	renderer: THREE.WebGLRenderer;
	scene: THREE.Scene;
	camera: THREE.PerspectiveCamera;
	controls: OrbitControls;
	grid: THREE.GridHelper;
	modelRoot: THREE.Group;
	mixer: THREE.AnimationMixer | null;
	timer: FrameTimer;
	raf: number;
	home: CameraState;
}

const MAX_BYTES = 256 * 1024 * 1024;

export default function ModelPreview({ file, host }: PluginFilePreviewProps): JSX.Element {
	const { t } = useTranslation();
	const containerRef = useRef<HTMLDivElement | null>(null);
	// Dedicated canvas host: React renders NO children into this element,
	// so Three.js appending/removing its canvas can never fight React's
	// overlay nodes (the 0.1.0 'removeChild' crash). See model.ts.
	const canvasHostRef = useRef<HTMLDivElement | null>(null);
	const refs = useRef<SceneRefs | null>(null);
	const [state, setState] = useState<LoadState>({ status: "loading" });
	const [wireframe, setWireframe] = useState(false);
	const [showGrid, setShowGrid] = useState(true);
	const [playing, setPlaying] = useState(false);
	const [hasAnimation, setHasAnimation] = useState(false);
	const [sent, setSent] = useState(false);
	const [reloadNonce, setReloadNonce] = useState(0);
	const wireframeRef = useRef(false);
	wireframeRef.current = wireframe;

	const applyWireframe = useCallback((root: THREE.Object3D, on: boolean) => {
		root.traverse((node) => {
			const mesh = node as THREE.Mesh;
			if (!mesh.isMesh) return;
			const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
			for (const mat of mats) {
				if (mat && "wireframe" in mat) (mat as THREE.MeshStandardMaterial).wireframe = on;
			}
		});
	}, []);

	// biome-ignore lint/correctness/useExhaustiveDependencies: t/applyWireframe/host are stable host callbacks; re-running setup on identity change would reload the model
	useEffect(() => {
		const container = containerRef.current;
		const canvasHost = canvasHostRef.current;
		if (!container || !canvasHost) return;
		let cancelled = false;
		let cleanup: (() => void) | null = null;
		// Partial teardown, armed as soon as the canvas is mounted so a
		// failure mid-setup (or unmount before setup finishes) still
		// detaches the canvas and disposes the renderer exactly once.
		let teardown: (() => void) | null = null;

		const setup = async () => {
			setState({ status: "loading" });
			const format = modelFormat(file.extension);
			if (!format) throw new Error(t("error.unsupported"));
			if (file.size > MAX_BYTES) throw new Error(t("error.tooLarge"));
			const [THREE, { OrbitControls: Controls }, bytes] = await Promise.all([
				loadThree(),
				import("three/addons/controls/OrbitControls.js"),
				file.readBytes({ maxBytes: MAX_BYTES }),
			]);
			if (cancelled) return;
			const loaded = await loadModel(format, bytes);
			if (cancelled) {
				disposeObject(loaded.object);
				return;
			}

			const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
			renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
			renderer.domElement.style.width = "100%";
			renderer.domElement.style.height = "100%";
			renderer.domElement.style.display = "block";
			// Append once into the React-childless host — never replaceChildren
			// on the React-managed container (it owns the loading/error overlays).
			mountCanvasOnce(canvasHost, renderer.domElement);
			let tornDown = false;
			teardown = () => {
				if (tornDown) return;
				tornDown = true;
				detachCanvas(renderer.domElement);
				renderer.dispose();
				renderer.forceContextLoss();
			};

			const scene = new THREE.Scene();
			scene.background = new THREE.Color(0x18181b);
			const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 100000);
			scene.add(new THREE.HemisphereLight(0xffffff, 0x334155, 1.1));
			const key = new THREE.DirectionalLight(0xffffff, 2.2);
			key.position.set(5, 8, 6);
			scene.add(key);
			const fill = new THREE.DirectionalLight(0xbfd4ff, 0.7);
			fill.position.set(-6, 3, -5);
			scene.add(fill);

			// Auto-center: shift model so its bbox center sits at origin, rest on grid.
			const modelRoot = new THREE.Group();
			loaded.object.position.sub(loaded.center);
			modelRoot.add(loaded.object);
			scene.add(modelRoot);

			const grid = new THREE.GridHelper(loaded.radius * 4, 20, 0x52525b, 0x3f3f46);
			grid.position.y = -loaded.info.size.y / 2;
			scene.add(grid);

			const controls = new Controls(camera, renderer.domElement);
			controls.enableDamping = true;
			controls.enablePan = true;

			const resize = () => {
				const w = container.clientWidth || 1;
				const h = container.clientHeight || 1;
				renderer.setSize(w, h, false);
				camera.aspect = w / h;
				camera.updateProjectionMatrix();
			};
			resize();

			const dist = fitDistance(loaded.radius, camera.fov, camera.aspect);
			const home: CameraState = {
				position: [dist * 0.7, dist * 0.5, dist * 0.7],
				target: [0, 0, 0],
			};
			// Restore persisted / pre-refresh camera when available.
			const restored = parseCameraState(host?.restoreViewState?.()?.custom);
			const start = restored ?? home;
			camera.position.set(...start.position);
			controls.target.set(...start.target);
			camera.near = Math.max(dist / 1000, 0.001);
			camera.far = dist * 100;
			camera.updateProjectionMatrix();
			controls.update();

			let mixer: THREE.AnimationMixer | null = null;
			if (loaded.animations.length > 0) {
				mixer = new THREE.AnimationMixer(loaded.object);
				for (const clip of loaded.animations) mixer.clipAction(clip).play();
				mixer.timeScale = 0;
			}

			const sceneRefs: SceneRefs = {
				renderer,
				scene,
				camera,
				controls,
				grid,
				modelRoot,
				mixer,
				timer: createFrameTimer(),
				raf: 0,
				home,
			};
			refs.current = sceneRefs;
			applyWireframe(modelRoot, wireframeRef.current);
			setHasAnimation(loaded.animations.length > 0);
			setPlaying(false);
			setState({ status: "loaded", info: loaded.info });

			const persistCamera = () => {
				host?.saveViewState?.({
					custom: cameraStateToCustom({
						position: camera.position.toArray() as [number, number, number],
						target: controls.target.toArray() as [number, number, number],
					}),
				});
			};
			controls.addEventListener("end", persistCamera);

			const observer = new ResizeObserver(resize);
			observer.observe(container);
			const tick = () => {
				sceneRefs.raf = requestAnimationFrame(tick);
				const delta = sceneRefs.timer.delta();
				sceneRefs.mixer?.update(delta);
				controls.update();
				renderer.render(scene, camera);
			};
			tick();

			cleanup = () => {
				persistCamera();
				cancelAnimationFrame(sceneRefs.raf);
				observer.disconnect();
				controls.removeEventListener("end", persistCamera);
				controls.dispose();
				sceneRefs.mixer?.stopAllAction();
				disposeObject(modelRoot);
				grid.geometry.dispose();
				(grid.material as THREE.Material).dispose();
				// detachCanvas checks parentNode first; teardown is once-only.
				teardown?.();
				if (refs.current === sceneRefs) refs.current = null;
			};
		};

		setup().catch((error: unknown) => {
			teardown?.();
			if (!cancelled) {
				setState({
					status: "error",
					message: error instanceof Error ? error.message : t("error.read"),
				});
			}
		});
		return () => {
			cancelled = true;
			// StrictMode double-mount: the first effect's cleanup may run
			// before its async setup mounted anything (teardown still null,
			// and the cancelled setup returns before mounting), or after
			// full setup (cleanup). Either path detaches at most once.
			(cleanup ?? teardown)?.();
		};
		// reloadNonce: file.watch / manual retry re-runs setup; camera restores
		// from view-state, so auto-refresh keeps the current viewpoint.
	}, [file, reloadNonce]);

	// Auto-refresh on on-disk change, preserving camera via view-state.
	useEffect(() => file.watch(() => setReloadNonce((n) => n + 1)).dispose, [file]);

	useEffect(() => {
		if (refs.current) applyWireframe(refs.current.modelRoot, wireframe);
	}, [wireframe, applyWireframe]);
	useEffect(() => {
		if (refs.current) refs.current.grid.visible = showGrid;
	}, [showGrid]);
	useEffect(() => {
		if (refs.current?.mixer) refs.current.mixer.timeScale = playing ? 1 : 0;
	}, [playing]);

	const resetView = useCallback(() => {
		const r = refs.current;
		if (!r) return;
		r.camera.position.set(...r.home.position);
		r.controls.target.set(...r.home.target);
		r.controls.update();
	}, []);

	// Keyboard shortcut: R / 0 resets the view (ignored while typing).
	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (!isResetViewKey(event)) return;
			const target = event.target as HTMLElement | null;
			if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
			resetView();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [resetView]);

	const screenshot = (): string | null => {
		const r = refs.current;
		if (!r) return null;
		r.renderer.render(r.scene, r.camera);
		return r.renderer.domElement.toDataURL("image/png");
	};

	const downloadScreenshot = () => {
		const dataUrl = screenshot();
		if (!dataUrl) return;
		const a = document.createElement("a");
		a.href = dataUrl;
		a.download = `${file.name.replace(/\.[^.]+$/, "")}-view.png`;
		a.click();
	};

	const sendToAgent = async () => {
		const r = refs.current;
		if (!r || !host?.sendToAgent || state.status !== "loaded") return;
		// Capture the current viewport; the SDK context carries the full-frame
		// image-region plus model/camera description (no image-attachment field
		// in PluginPreviewAgentContext yet — PNG download covers the raw shot).
		screenshot();
		await host.sendToAgent({
			kind: "image-region",
			region: { x: 0, y: 0, width: 1, height: 1, unit: "normalized" },
			text: describeModelForAgent(file.name, state.info, {
				position: r.camera.position.toArray() as [number, number, number],
				target: r.controls.target.toArray() as [number, number, number],
			}),
		});
		setSent(true);
		setTimeout(() => setSent(false), 2000);
	};

	const info = state.status === "loaded" ? state.info : null;
	return (
		<div className="flex h-full min-h-0 flex-col bg-[#18181b] text-zinc-100">
			<div className="flex shrink-0 flex-wrap items-center gap-1.5 px-3 py-2">
				<Button size="sm" variant="ghost" onClick={resetView} disabled={!info}>
					{t("action.resetView")}
				</Button>
				<Button
					size="sm"
					variant={wireframe ? "secondary" : "ghost"}
					onClick={() => setWireframe((v) => !v)}
					disabled={!info}
				>
					{t("action.wireframe")}
				</Button>
				<Button
					size="sm"
					variant={showGrid ? "secondary" : "ghost"}
					onClick={() => setShowGrid((v) => !v)}
					disabled={!info}
				>
					{t("action.grid")}
				</Button>
				{hasAnimation ? (
					<Button size="sm" variant="ghost" onClick={() => setPlaying((v) => !v)}>
						{playing ? t("action.pause") : t("action.play")}
					</Button>
				) : null}
				<Button size="sm" variant="ghost" onClick={downloadScreenshot} disabled={!info}>
					{t("action.screenshot")}
				</Button>
				{host?.sendToAgent ? (
					<Button size="sm" variant="ghost" onClick={() => void sendToAgent()} disabled={!info}>
						{sent ? t("action.sent") : t("action.sendToAgent")}
					</Button>
				) : null}
				<span className="ml-auto text-[11px] text-zinc-400">{t("hint.controls")}</span>
			</div>
			<div ref={containerRef} className="relative min-h-0 flex-1">
				{/* Canvas host: intentionally childless in JSX — Three.js owns
				    the canvas appended here; overlays below are React siblings. */}
				<div ref={canvasHostRef} className="absolute inset-0" />
				{state.status === "loading" ? (
					<div className="absolute inset-0 flex items-center justify-center text-sm text-zinc-400">
						{t("state.loading")}
					</div>
				) : null}
				{state.status === "error" ? (
					<div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
						<p className="text-sm text-zinc-300">{t("error.read")}</p>
						<p className="max-w-md text-xs break-all text-zinc-500">{state.message}</p>
						<Button size="sm" variant="secondary" onClick={() => setReloadNonce((n) => n + 1)}>
							{t("action.retry")}
						</Button>
					</div>
				) : null}
			</div>
			{info ? (
				<div className="flex shrink-0 flex-wrap gap-x-4 gap-y-1 border-t border-zinc-800 px-3 py-2 text-[11px] text-zinc-400">
					<span>{info.format.toUpperCase()}</span>
					<span>{formatBytes(file.size)}</span>
					<span>
						{t("info.meshes")} {formatCount(info.meshes)}
					</span>
					<span>
						{t("info.vertices")} {formatCount(info.vertices)}
					</span>
					<span>
						{t("info.triangles")} {formatCount(info.triangles)}
					</span>
					<span>
						{t("info.materials")} {formatCount(info.materials)}
					</span>
					<span>
						{t("info.textures")} {formatCount(info.textures)}
					</span>
					<span>
						{t("info.size")} {formatModelSize(info.size)}
					</span>
					{info.animations.length > 0 ? (
						<span>
							{t("info.animations")} {info.animations.join(", ")}
						</span>
					) : null}
				</div>
			) : null}
		</div>
	);
}
