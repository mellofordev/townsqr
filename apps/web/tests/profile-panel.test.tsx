// @vitest-environment jsdom
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { channelId, workspaceId } from "@townsqr/contract/model";
import type { Person, Workspace } from "@townsqr/contract/workspace";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { type Call, useCall } from "#/features/town/use-call.ts";
import { api } from "#/lib/api.ts";
import { createAppRouter } from "#/router.tsx";
import { testPostId } from "./ids.ts";

vi.mock("#/lib/api.ts", async () => (await import("./api-mock.ts")).apiModule);
vi.mock("@townsqr/client/room-socket", () => ({
	openRoomSocket: vi.fn(() => ({
		close: vi.fn(),
		isOpen: () => true,
		send: vi.fn(),
	})),
}));
vi.mock("#/features/town/use-call.ts", async (original) => ({
	...(await original<typeof import("#/features/town/use-call.ts")>()),
	useCall: vi.fn(),
}));

const general = {
	id: channelId.parse("channel-1"),
	name: "General",
	slug: "general",
	restricted: false,
	icon: null,
};
const user = {
	id: "user-jo",
	memberId: "member-jo",
	name: "Jo Lee",
	email: "jo@example.com",
	presence: { away: false, status: null },
};
const workspace: Workspace = {
	channels: [general],
	user,
	name: "Studio",
	slug: "studio",
	role: "owner",
	id: workspaceId.parse("studio"),
	canManageWorkspace: true,
	inviteCode: null,
};
const ana: Person = {
	memberId: "member-ana",
	name: "Ana Ruiz",
	role: "admin",
	status: null,
};
const scout: Person = {
	memberId: "member-scout",
	name: "Scout",
	role: "member",
	status: null,
	agent: {
		kind: "claude-code",
		owner: { memberId: ana.memberId, name: ana.name },
	},
};
const join = vi.fn<Call["join"]>();
const idle = {
	channel: null,
	postId: null,
	self: null,
	peers: [],
	muted: false,
	blocked: false,
	health: { talking: false, poor: false },
	expanded: false,
	setExpanded: vi.fn(),
	cardVisible: false,
	trackCard: vi.fn(),
	join,
} as unknown as Call;

function post(id: number, author: { memberId: string; name: string }) {
	return {
		id: testPostId(id),
		channelId: general.id,
		parentId: null,
		body: "Hello",
		attachments: [],
		mentions: [],
		isAuthor: false,
		canDelete: false,
		authorName: author.name,
		authorMemberId: author.memberId,
		createdAt: new Date(),
		reactions: [],
	};
}

function renderFeed() {
	vi.spyOn(window, "scrollTo").mockImplementation(() => {});
	const router = createAppRouter();
	router.update({
		context: router.options.context,
		history: createMemoryHistory({ initialEntries: ["/studio"] }),
	});
	render(<RouterProvider router={router} />);
	return router;
}

async function openProfile(name: string) {
	const trigger = await screen.findByRole("button", { name });
	fireEvent.click(trigger);
	const element = screen.getByRole("complementary", { name: "Profile" });
	return { trigger, element, panel: within(element) };
}

beforeEach(() => {
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			disconnect() {}
			unobserve() {}
		},
	);
	vi.mocked(useCall).mockReturnValue(idle);
	vi.mocked(api.session.get).mockResolvedValue(user);
	vi.mocked(api.workspaces.get).mockResolvedValue(workspace);
	vi.mocked(api.workspaces.list).mockResolvedValue({
		items: [{ id: workspace.id, slug: "studio", name: "Studio" }],
		defaultSlug: "studio",
	});
	vi.mocked(api.workspaces.people).mockResolvedValue([ana, scout]);
	vi.mocked(api.posts.feed).mockResolvedValue({
		posts: [post(3, ana), post(2, scout), post(1, user)],
		before: null,
	});
	vi.mocked(api.dms.inbox).mockResolvedValue([]);
	vi.mocked(api.dms.history).mockResolvedValue({ messages: [], before: null });
	vi.mocked(api.notifications.list).mockResolvedValue({
		items: [],
		before: null,
		unread: 0,
	});
	vi.mocked(api.notifications.preferences).mockResolvedValue([]);
	vi.mocked(api.town.ring).mockResolvedValue({ rung: 1 });
});

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

test("a name opens the profile in place, and Message goes on to the conversation", async () => {
	const router = renderFeed();
	const { panel } = await openProfile("Ana Ruiz");
	expect(await panel.findByRole("heading", { name: "Ana Ruiz" })).toBeTruthy();
	expect(panel.getByText("admin")).toBeTruthy();
	expect(router.state.location.pathname).toBe("/studio");

	fireEvent.click(panel.getByRole("link", { name: "Message" }));
	await waitFor(() =>
		expect(router.state.location.pathname).toBe("/studio/dm/member-ana"),
	);
	expect(screen.queryByRole("complementary", { name: "Profile" })).toBeNull();
});

test("an agent and its owner link to each other, and Escape returns focus", async () => {
	renderFeed();
	const { trigger, element, panel } = await openProfile("Scout");
	fireEvent.click(await panel.findByRole("button", { name: "Ana Ruiz" }));
	const agents = within(await panel.findByRole("region", { name: "Agents" }));
	fireEvent.click(agents.getByRole("button", { name: /Scout/ }));
	expect(await panel.findByRole("heading", { name: "Scout" })).toBeTruthy();
	expect(panel.queryByRole("button", { name: "Start Town" })).toBeNull();

	fireEvent.keyDown(element, { key: "Escape" });
	expect(screen.queryByRole("complementary", { name: "Profile" })).toBeNull();
	expect(document.activeElement).toBe(trigger);
});

test("your own profile offers editing instead of a Town", async () => {
	renderFeed();
	const { panel } = await openProfile("Jo Lee");
	expect(
		panel.getByRole("link", { name: "Edit profile" }).getAttribute("href"),
	).toBe("/studio/settings/account");
	expect(panel.queryByRole("button", { name: "Start Town" })).toBeNull();
});

test("starting a Town from a profile rings that person once you are in", async () => {
	renderFeed();
	const { panel } = await openProfile("Ana Ruiz");
	fireEvent.click(await panel.findByRole("button", { name: "Start Town" }));
	fireEvent.click(await screen.findByRole("menuitem", { name: "General" }));
	expect(join).toHaveBeenCalledExactlyOnceWith(
		general,
		undefined,
		expect.any(Function),
	);
	expect(api.town.ring).not.toHaveBeenCalled();

	join.mock.calls[0]?.[2]?.(testPostId(9));
	await waitFor(() =>
		expect(api.town.ring).toHaveBeenCalledWith({
			organizationId: workspace.id,
			postId: testPostId(9),
			memberIds: [ana.memberId],
		}),
	);
});
