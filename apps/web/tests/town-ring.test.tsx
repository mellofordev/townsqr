// @vitest-environment jsdom
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { channelId } from "@townsqr/contract/model";
import type { Notification } from "@townsqr/contract/notifications";
import type { Workspace } from "@townsqr/contract/workspace";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { IncomingRing, useIncomingRing } from "#/features/town/ring.tsx";
import { type Call, CallContext } from "#/features/town/use-call.ts";
import { WorkspaceContext } from "#/store/workspace.ts";
import { testPostId } from "./ids.ts";

const markRead = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("#/lib/api.ts", () => ({ api: { notifications: { markRead } } }));

const silence = vi.hoisted(() => vi.fn());
vi.mock("#/lib/sounds.ts", () => ({ startRinging: () => silence }));

const general = { id: channelId.parse("general"), name: "general" };
const design = { id: channelId.parse("design"), name: "design" };
const workspace = {
	id: "studio",
	channels: [general, design],
} as unknown as Workspace;
const notification = {
	id: "ring-1",
	kind: "ring",
	actor: { memberId: "maya", name: "Maya" },
	channelId: general.id,
	postId: testPostId(5),
} as unknown as Notification;
const join = vi.fn();
let ring: (notification: Notification) => void;

function Sidebar({ channel }: { channel: object | null }) {
	const call = { channel, join } as unknown as Call;
	ring = useIncomingRing(workspace, call);
	return (
		<WorkspaceContext value={workspace}>
			<CallContext value={call}>
				<IncomingRing />
			</CallContext>
		</WorkspaceContext>
	);
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.clearAllMocks();
});

test("joining from a ring silences it and opens that Town", () => {
	render(<Sidebar channel={null} />);
	act(() => ring(notification));
	expect(screen.getByRole("alert").textContent).toContain(
		"Ringing you to #general",
	);
	fireEvent.click(screen.getByText("Join"));
	expect(join).toHaveBeenCalledExactlyOnceWith(general, testPostId(5));
	expect(markRead).toHaveBeenCalledOnce();
	expect(silence).toHaveBeenCalledOnce();
	expect(screen.queryByRole("alert")).toBeNull();
});

test("a ring ends when declined or unanswered", () => {
	render(<Sidebar channel={null} />);
	act(() => ring(notification));
	fireEvent.click(screen.getByText("Decline"));
	expect(screen.queryByRole("alert")).toBeNull();
	act(() => ring(notification));
	act(() => vi.advanceTimersByTime(30_000));
	expect(screen.queryByRole("alert")).toBeNull();
	expect(silence).toHaveBeenCalledTimes(2);
	expect(join).not.toHaveBeenCalled();
});

test("a ring cannot interrupt another Town and clears once its own is joined", () => {
	const { rerender } = render(<Sidebar channel={design} />);
	act(() => ring(notification));
	expect(screen.getByText("Join").closest("button")?.disabled).toBe(true);
	rerender(<Sidebar channel={general} />);
	expect(screen.queryByRole("alert")).toBeNull();
	act(() => ring(notification));
	expect(screen.queryByRole("alert")).toBeNull();
	expect(silence).toHaveBeenCalledOnce();
});
