import babel from "@rolldown/plugin-babel";
import { reactCompilerPreset } from "@vitejs/plugin-react";

export function reactCompiler() {
	const preset = reactCompilerPreset();
	preset.rolldown.filter = {
		...preset.rolldown.filter,
		id: { include: [/\/apps\/web\/src\/.*\.[jt]sx?(?:$|\?)/] },
	};
	return babel({ presets: [preset] });
}
