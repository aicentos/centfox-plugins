/**
 * Pure helpers shared by official Centfox plugins.
 *
 * Keep this package dependency-free and host-free: anything needing React,
 * the Plugin SDK, or a rendering library belongs in the plugin itself.
 * Extract code here only when a second plugin actually needs it.
 */

/** Normalize an extension: trim, lower-case, strip a leading dot. */
export function normalizeExtension(extension: string): string {
	return extension.trim().toLowerCase().replace(/^\./, "");
}

/** Extension of a file name (normalized), or "" when there is none. */
export function extensionOf(fileName: string): string {
	const base = fileName.split(/[\\/]/).pop() ?? "";
	const dot = base.lastIndexOf(".");
	return dot > 0 ? normalizeExtension(base.slice(dot + 1)) : "";
}

export function isSupportedExtension(fileName: string, extensions: readonly string[]): boolean {
	return extensions.includes(extensionOf(fileName));
}

export function formatBytes(bytes: number): string {
	if (!bytes || !Number.isFinite(bytes) || bytes < 0) return "0 B";
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
	return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function formatCount(n: number): string {
	return n.toLocaleString("en-US");
}
