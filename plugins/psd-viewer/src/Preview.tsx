import type { PluginFilePreviewProps } from "@centfox-org/plugin-sdk";
import { formatBytes } from "@centfox-plugins/preview-kit";
import { readPsd } from "ag-psd";
import { useEffect, useState } from "react";
import { flattenLayers, isPsdHeader, MAX_PSD_BYTES, type FlatLayer } from "./psd";

interface Loaded {
	width: number;
	height: number;
	layers: FlatLayer[];
	dataUrl: string | null;
}

/**
 * PSD preview: composite image + layer tree, parsed locally with ag-psd.
 * Layer pixel data is skipped (only the flattened composite is decoded),
 * so large documents stay cheap. No uploads, no network.
 */
export default function Preview({ file }: PluginFilePreviewProps) {
	const [loaded, setLoaded] = useState<Loaded | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [actualSize, setActualSize] = useState(false);

	useEffect(() => {
		let cancelled = false;
		setLoaded(null);
		setError(null);
		(async () => {
			if (file.size > MAX_PSD_BYTES) throw new Error(`文件过大（${formatBytes(file.size)}），超过预览上限`);
			const buffer = await file.readBytes({ maxBytes: MAX_PSD_BYTES });
			if (!isPsdHeader(new Uint8Array(buffer.slice(0, 4)))) throw new Error("不是有效的 PSD 文件（缺少 8BPS 签名）");
			const psd = readPsd(buffer, { skipLayerImageData: true, skipThumbnail: true });
			let dataUrl: string | null = null;
			if (psd.canvas) {
				dataUrl = psd.canvas.toDataURL("image/png");
			} else if (psd.imageData) {
				const canvas = document.createElement("canvas");
				canvas.width = psd.imageData.width;
				canvas.height = psd.imageData.height;
				const ctx = canvas.getContext("2d");
				if (ctx) {
					ctx.putImageData(
						new ImageData(new Uint8ClampedArray(psd.imageData.data), psd.imageData.width, psd.imageData.height),
						0,
						0,
					);
					dataUrl = canvas.toDataURL("image/png");
				}
			}
			if (!cancelled) {
				setLoaded({ width: psd.width, height: psd.height, layers: flattenLayers(psd.children), dataUrl });
			}
		})().catch((err: unknown) => {
			if (!cancelled) setError(err instanceof Error ? err.message : "无法预览此文件");
		});
		return () => {
			cancelled = true;
		};
	}, [file]);

	if (error) return <div className="p-4 text-sm">%error.read%：{error}</div>;
	if (!loaded) return <div className="p-4 text-sm">%state.loading%</div>;
	return (
		<div className="flex h-full min-h-0">
			<div className="flex min-w-0 flex-1 flex-col">
				<div className="flex items-center gap-3 border-b px-4 py-2 text-xs opacity-80">
					<span>
						{file.name} · {loaded.width}×{loaded.height} · {formatBytes(file.size)}
					</span>
					<button type="button" className="underline" onClick={() => setActualSize((v) => !v)}>
						{actualSize ? "适应窗口" : "100%"}
					</button>
				</div>
				<div className="min-h-0 flex-1 overflow-auto p-4">
					{loaded.dataUrl ? (
						<img
							src={loaded.dataUrl}
							alt={file.name}
							className={actualSize ? "max-w-none" : "mx-auto max-h-full max-w-full object-contain"}
							style={{
								backgroundImage: "repeating-conic-gradient(rgba(127,127,127,0.25) 0% 25%, transparent 0% 50%)",
								backgroundSize: "16px 16px",
							}}
						/>
					) : (
						<div className="text-sm opacity-70">此 PSD 没有可解码的合成图（可能未保存兼容合成图）。</div>
					)}
				</div>
			</div>
			<aside className="w-64 shrink-0 overflow-auto border-l p-3 text-xs">
				<div className="mb-2 font-medium">图层（{loaded.layers.length}）</div>
				{loaded.layers.length === 0 && <div className="opacity-60">无图层信息</div>}
				{loaded.layers.map((layer, i) => (
					<div
						key={`${i}-${layer.name}`}
						className="flex items-baseline gap-1 py-0.5"
						style={{ paddingLeft: layer.depth * 14, opacity: layer.hidden ? 0.45 : 1 }}
					>
						<span>{layer.isGroup ? "▸" : "·"}</span>
						<span className="min-w-0 flex-1 truncate" title={layer.name}>
							{layer.name}
						</span>
						{!layer.isGroup && layer.width > 0 && (
							<span className="opacity-50">
								{layer.width}×{layer.height}
							</span>
						)}
						{layer.hidden && <span className="opacity-50">隐藏</span>}
					</div>
				))}
			</aside>
		</div>
	);
}
