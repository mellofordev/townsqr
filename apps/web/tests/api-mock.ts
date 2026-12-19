import { contract } from "@townsqr/contract/contract";
import { vi } from "vitest";

function stub(node: object): unknown {
	if ("~orpc" in node) return vi.fn();
	return Object.fromEntries(
		Object.entries(node).map(([key, value]) => [key, stub(value)]),
	);
}

export const apiModule = {
	api: stub(contract),
	connectRealtime: vi.fn(
		async () => "ws://localhost:3000/api/realtime?ticket=test",
	),
};
