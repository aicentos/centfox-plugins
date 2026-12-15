import type { PluginFilePreviewProps } from "@centfox-org/plugin-sdk";
import { formatBytes } from "@centfox-plugins/preview-kit";
import { useEffect, useState } from "react";

/**
 * Minimal preview: reads the file as text. Replace with the real renderer.
 * Rules: local files stay local (no uploads), release resources on unmount,
 * degrade to an in-preview error instead of throwing.
 */
export default function Preview({ file }: PluginFilePreviewProps) {
	const [text, setText] = useState<string | null>(null);
	const [error, setError] = useState(false);
	useEffect(() => {
		let cancelled = false;
		file
			.readText()
			.then((value) => {
				if (!cancelled) setText(value);
			})
			.catch(() => {
				if (!cancelled) setError(true);
			});
		return () => {
			cancelled = true;
		};
	}, [file]);
	if (error) return <div className="p-4 text-sm">%error.read%</div>;
	if (text === null) return <div className="p-4 text-sm">%state.loading%</div>;
	return (
		<div className="flex h-full flex-col">
			<div className="border-b px-4 py-2 text-xs opacity-70">
				{file.name} · {formatBytes(file.size)}
			</div>
			<pre className="min-h-0 flex-1 overflow-auto p-4 text-xs">{text}</pre>
		</div>
	);
}
