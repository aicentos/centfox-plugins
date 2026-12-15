import tailwindcss from "@tailwindcss/vite";
import { centfoxPluginFederation } from "@centfox-org/plugin-vite";
import { defineConfig } from "vite";

export default defineConfig({
	plugins: [
		tailwindcss(),
		centfoxPluginFederation({
			name: "__REMOTE_NAME__",
			entry: "./src/index.tsx",
			// hostUi: true, // 仅在导入 @centfox-org/ui 时开启，并把该包加入 devDependencies
		}),
	],
	esbuild: { jsx: "automatic", jsxImportSource: "react" },
});
