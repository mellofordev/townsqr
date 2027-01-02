import { execFile } from "node:child_process";
import type { ProjectStatus } from "@townsqr/contract/desktop";

// Null when the folder is not a Git repository.
export function projectStatus(path: string) {
	return new Promise<ProjectStatus | null>((resolve) => {
		execFile(
			"git",
			["-C", path, "status", "--porcelain=v2", "--branch"],
			{
				timeout: 5000,
				maxBuffer: 8 * 1024 * 1024,
				env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" },
			},
			(error, output) => {
				if (error) return resolve(null);
				const lines = output.split("\n").filter(Boolean);
				const head = lines
					.find((line) => line.startsWith("# branch.head "))
					?.slice("# branch.head ".length);
				resolve({
					branch: head && head !== "(detached)" ? head : null,
					changes: lines.filter((line) => !line.startsWith("#")).length,
				});
			},
		);
	});
}
