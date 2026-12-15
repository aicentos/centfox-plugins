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
	three: typeof THREE;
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

/** Host theme: html.dark class wins, else --background luminance. */
function detectDark(): boolean {
	const root = document.documentElement;
	if (root.classList.contains("dark")) return true;
	if (root.classList.contains("light")) return false;
	const bg = getComputedStyle(root).getPropertyValue("--background").trim();
	const m = bg.match(/(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)%[\s,]+(\d+(?:\.\d+)?)%/);
	if (m) return Number(m[3]) < 50;
	const hex = bg.match(/^#([0-9a-f]{6})$/i);
	if (hex) {
		const n = parseInt(hex[1], 16);
		return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 < 0.5;
	}
	return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
}

const ICONS: Record<string, string> = {
	reset: "M3 12a9 9 0 1 0 3-6.7L3 8",
	resetHead: "M3 3v5h5",
	wireframe: "M12 2.7 21 7.5v9L12 21.3 3 16.5v-9L12 2.7ZM3 7.5l9 4.8 9-4.8M12 12.3v9",
	grid: "M3 9h18M3 15h18M9 3v18M15 3v18M3 3h18v18H3z",
	play: "m6 4 14 8-14 8z",
	pause: "M7 4h3v16H7zM14 4h3v16h-3z",
	camera: "M4 8h3l2-3h6l2 3h3v11H4z",
	cameraLens: "",
	send: "m21 3-9.5 9.5M21 3l-6.8 18-2.7-7.5L4 10.8z",
};
function Icon({ name }: { name: string }): JSX.Element {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
			<path d={ICONS[name]} />
			{name === "reset" ? <path d={ICONS.resetHead} /> : null}
			{name === "camera" ? <circle cx="12" cy="13" r="3.2" /> : null}
		</svg>
	);
}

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
	const [dark, setDark] = useState(false);
	const darkRef = useRef(false);
	useEffect(() => {
		const update = () => {
			const d = detectDark();
			darkRef.current = d;
			setDark(d);
		};
		update();
		const observer = new MutationObserver(update);
		observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style", "data-theme"] });
		return () => observer.disconnect();
	}, []);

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

			const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
			renderer.setClearColor(0x000000, 0);
			renderer.shadowMap.enabled = true;
			renderer.shadowMap.type = THREE.PCFSoftShadowMap;
			renderer.toneMapping = THREE.ACESFilmicToneMapping;
			renderer.toneMappingExposure = 1.06;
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
			// Transparent canvas: the CSS theme gradient is the backdrop.
			const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 100000);
			scene.add(new THREE.HemisphereLight(0xffffff, 0x8a93a6, 0.95));
			const key = new THREE.DirectionalLight(0xfff2e2, 2.4);
			key.position.set(loaded.radius * 1.6, loaded.radius * 2.4, loaded.radius * 1.8);
			key.castShadow = true;
			key.shadow.mapSize.set(2048, 2048);
			key.shadow.camera.left = -loaded.radius * 1.6;
			key.shadow.camera.right = loaded.radius * 1.6;
			key.shadow.camera.top = loaded.radius * 1.6;
			key.shadow.camera.bottom = -loaded.radius * 1.6;
			key.shadow.camera.far = loaded.radius * 8;
			key.shadow.bias = -0.0004;
			key.shadow.radius = 6;
			scene.add(key);
			const fill = new THREE.DirectionalLight(0xbfd4ff, 0.65);
			fill.position.set(-loaded.radius * 2, loaded.radius, -loaded.radius * 1.4);
			scene.add(fill);
			const rim = new THREE.DirectionalLight(0xffd9b0, 0.9);
			rim.position.set(-loaded.radius, loaded.radius * 1.6, -loaded.radius * 2.4);
			scene.add(rim);

			// Auto-center: shift model so its bbox center sits at origin, rest on grid.
			const modelRoot = new THREE.Group();
			loaded.object.position.sub(loaded.center);
			modelRoot.add(loaded.object);
			scene.add(modelRoot);

			loaded.object.traverse((node) => {
				const mesh = node as THREE.Mesh;
				if (mesh.isMesh) {
					mesh.castShadow = true;
					mesh.receiveShadow = true;
				}
			});
			const groundY = -loaded.info.size.y / 2;
			const ground = new THREE.Mesh(
				new THREE.PlaneGeometry(loaded.radius * 8, loaded.radius * 8),
				new THREE.ShadowMaterial({ opacity: darkRef.current ? 0.34 : 0.2 }),
			);
			ground.rotation.x = -Math.PI / 2;
			ground.position.y = groundY;
			ground.receiveShadow = true;
			scene.add(ground);
			const grid = new THREE.GridHelper(
				loaded.radius * 6,
				60,
				darkRef.current ? 0x8b8b96 : 0x9a9aa5,
				darkRef.current ? 0x55555f : 0xc4c4cc,
			);
			const gridMat = grid.material as THREE.Material;
			gridMat.transparent = true;
			gridMat.opacity = darkRef.current ? 0.32 : 0.4;
			gridMat.depthWrite = false;
			grid.position.y = groundY + loaded.radius * 0.001;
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
				three: THREE,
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
				ground.geometry.dispose();
				(ground.material as THREE.Material).dispose();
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
		r.scene.background = new r.three.Color(darkRef.current ? 0x17171a : 0xf4f4f5);
		r.renderer.render(r.scene, r.camera);
		const url = r.renderer.domElement.toDataURL("image/png");
		r.scene.background = null;
		return url;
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
	const tool = (active: boolean) => ({ "data-active": active || undefined });
	return (
		<div className="m3d-root" data-dark={dark || undefined}>
			<div ref={containerRef} className="m3d-stage">
				{/* Canvas host: intentionally childless in JSX — Three.js owns
				    the canvas appended here; overlays below are React siblings. */}
				<div ref={canvasHostRef} className="m3d-canvas-host" />
			</div>
			<div className="m3d-toolbar m3d-glass m3d-fade-in">
				<button type="button" className="m3d-tool" onClick={resetView} disabled={!info} title={t("action.resetView")}>
					<Icon name="reset" />
					{t("action.resetView")}
				</button>
				<span className="m3d-tool-sep" />
				<button type="button" className="m3d-tool" {...tool(wireframe)} onClick={() => setWireframe((v) => !v)} disabled={!info}>
					<Icon name="wireframe" />
					{t("action.wireframe")}
				</button>
				<button type="button" className="m3d-tool" {...tool(showGrid)} onClick={() => setShowGrid((v) => !v)} disabled={!info}>
					<Icon name="grid" />
					{t("action.grid")}
				</button>
				{hasAnimation ? (
					<button type="button" className="m3d-tool" {...tool(playing)} onClick={() => setPlaying((v) => !v)}>
						<Icon name={playing ? "pause" : "play"} />
						{playing ? t("action.pause") : t("action.play")}
					</button>
				) : null}
				<span className="m3d-tool-sep" />
				<button type="button" className="m3d-tool" onClick={downloadScreenshot} disabled={!info}>
					<Icon name="camera" />
					{t("action.screenshot")}
				</button>
				{host?.sendToAgent ? (
					<button type="button" className="m3d-tool" onClick={() => void sendToAgent()} disabled={!info}>
						<Icon name="send" />
						{sent ? t("action.sent") : t("action.sendToAgent")}
					</button>
				) : null}
			</div>
			{state.status === "loading" ? (
				<div className="m3d-center">
					<div className="m3d-skeleton-cube" />
					<div className="m3d-skeleton-bar" style={{ width: 180 }} />
					<div className="m3d-skeleton-bar" style={{ width: 120 }} />
					<p className="m3d-loading-text">{t("state.loading")}</p>
				</div>
			) : null}
			{state.status === "error" ? (
				<div className="m3d-center">
					<div className="m3d-error-card m3d-glass">
						<p style={{ fontSize: 14, fontWeight: 600, margin: 0 }}>{t("error.read")}</p>
						<p style={{ fontSize: 12, opacity: 0.6, margin: 0, wordBreak: "break-all" }}>{state.message}</p>
						<Button size="sm" variant="secondary" onClick={() => setReloadNonce((n) => n + 1)}>
							{t("action.retry")}
						</Button>
					</div>
				</div>
			) : null}
			{info ? (
				<>
					<p className="m3d-hint">{t("hint.controls")}</p>
					<aside className="m3d-info m3d-glass m3d-fade-in">
						<div className="m3d-info-title">
							<span className="m3d-info-format">{info.format.toUpperCase()}</span>
							<span className="m3d-info-size">{formatBytes(file.size)}</span>
						</div>
						<dl className="m3d-info-grid">
							<dt>{t("info.meshes")}</dt>
							<dd>{formatCount(info.meshes)}</dd>
							<dt>{t("info.vertices")}</dt>
							<dd>{formatCount(info.vertices)}</dd>
							<dt>{t("info.triangles")}</dt>
							<dd>{formatCount(info.triangles)}</dd>
							<dt>{t("info.materials")}</dt>
							<dd>{formatCount(info.materials)}</dd>
							<dt>{t("info.textures")}</dt>
							<dd>{formatCount(info.textures)}</dd>
							<dt>{t("info.size")}</dt>
							<dd>{formatModelSize(info.size)}</dd>
						</dl>
						{info.animations.length > 0 ? (
							<p className="m3d-info-anim">
								{t("info.animations")} {info.animations.join(", ")}
							</p>
						) : null}
					</aside>
				</>
			) : null}
		</div>
	);
}
