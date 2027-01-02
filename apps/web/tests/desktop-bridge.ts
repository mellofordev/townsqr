import type { DesktopBridge } from "@townsqr/contract/desktop";
import { vi } from "vitest";

// What the desktop app adds to the page, with two projects picked.
export function desktopBridge() {
	return {
		agentFolder: vi.fn(async () => null),
		chooseAgentFolder: vi.fn(async () => null),
		clearAgentFolder: vi.fn(async () => {}),
		projects: vi.fn(async () => [
			{ path: "/code/shop", name: "shop" },
			{ path: "/code/town", name: "town" },
		]),
		addProject: vi.fn(async () => null),
		projectStatus: vi.fn(async () => ({ branch: "main", changes: 2 })),
		sessionSetup: vi.fn(async () => ({
			project: "/code/shop",
			access: "auto" as const,
		})),
		saveSessionSetup: vi.fn(async () => {}),
		caffeine: vi.fn(async () => false),
		setCaffeine: vi.fn(async () => {}),
		onCaffeine: vi.fn(() => () => {}),
	} satisfies DesktopBridge;
}
