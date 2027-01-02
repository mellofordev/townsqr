// @vitest-environment jsdom
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { channelId, workspaceId } from "@townsqr/contract/model";
import type { Session, SessionDetail } from "@townsqr/contract/sessions";
import type { Person, Workspace } from "@townsqr/contract/workspace";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { api } from "#/lib/api.ts";
import { createAppRouter } from "#/router.tsx";
import { desktopBridge } from "./desktop-bridge.ts";

vi.mock("#/lib/api.ts", async () => (await import("./api-mock.ts")).apiModule);
vi.mock("@townsqr/client/room-socket", () => ({
	openRoomSocket: vi.fn(() => ({
		close: vi.fn(),
		isOpen: () => true,
		send: vi.fn(),
	})),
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
	role: "member",
	id: workspaceId.parse("studio"),
	canManageWorkspace: false,
	inviteCode: null,
};
const person = (
	memberId: string,
	name: string,
	agent?: Person["agent"],
): Person => ({ memberId, name, role: "member", status: null, agent });
const ana = person("member-ana", "Ana Ruiz");
const scout = person("member-scout", "Scout", {
	kind: "claude-code",
	owner: { memberId: "member-ana", name: "Ana Ruiz" },
});
const juno = person("member-juno", "Juno", {
	kind: "codex",
	owner: { memberId: "member-jo", name: "Jo Lee" },
});

function renderAt(url: string) {
	vi.spyOn(window, "scrollTo").mockImplementation(() => {});
	const router = createAppRouter();
	router.update({
		context: router.options.context,
		history: createMemoryHistory({ initialEntries: [url] }),
	});
	render(<RouterProvider router={router} />);
	return router;
}

const rover = person("member-rover", "Rover", {
	kind: "claude-code",
	owner: { memberId: "member-jo", name: "Jo Lee" },
});

const id = "0f0e0d0c-0b0a-4908-8706-050403020100";
const runId = "1f0e0d0c-0b0a-4908-8706-050403020100";
const session: Session = {
	id,
	title: "Fix the checkout",
	project: "shop",
	agentId: juno.memberId,
	activeAt: Date.now(),
	unread: false,
	state: "idle",
};
const detail: SessionDetail = {
	...session,
	earlier: false,
	runs: [],
	messages: [
		{
			id: "2f0e0d0c-0b0a-4908-8706-050403020100",
			author: { memberId: user.memberId, name: user.name },
			mine: true,
			body: "The checkout is slow",
			mentions: [],
			createdAt: Date.now(),
		},
		{
			id: "3f0e0d0c-0b0a-4908-8706-050403020100",
			author: { memberId: juno.memberId, name: "Juno", agent: "codex" },
			mine: false,
			body: "Fixed. @Rover is reviewing.",
			mentions: [{ memberId: rover.memberId, name: "Rover" }],
			createdAt: Date.now(),
			work: { runId, duration: 72_000, steps: 2 },
		},
	],
};
let desktop: ReturnType<typeof desktopBridge>;

beforeEach(() => {
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			disconnect() {}
			unobserve() {}
		},
	);
	vi.stubGlobal(
		"matchMedia",
		vi.fn(() => ({
			matches: false,
			addEventListener: vi.fn(),
			removeEventListener: vi.fn(),
		})),
	);
	vi.mocked(api.session.get).mockResolvedValue(user);
	vi.mocked(api.workspaces.get).mockResolvedValue(workspace);
	vi.mocked(api.workspaces.list).mockResolvedValue({
		items: [{ id: workspace.id, slug: "studio", name: "Studio" }],
		defaultSlug: "studio",
	});
	vi.mocked(api.workspaces.people).mockResolvedValue([ana, juno, rover, scout]);
	vi.mocked(api.sessions.list).mockResolvedValue([session]);
	vi.mocked(api.sessions.get).mockResolvedValue(detail);
	window.townsqrDesktop = desktop = desktopBridge();
	localStorage.clear();
	localStorage.setItem("townsqr:agents-tour", "1");
	vi.mocked(api.posts.feed).mockResolvedValue({ posts: [], before: null });
	vi.mocked(api.dms.inbox).mockResolvedValue([]);
	vi.mocked(api.notifications.list).mockResolvedValue({
		items: [],
		before: null,
		unread: 0,
	});
	vi.mocked(api.notifications.preferences).mockResolvedValue([]);
});

afterEach(() => {
	cleanup();
	delete window.townsqrDesktop;
	vi.clearAllMocks();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

// The editor listens to the browser's own input, which jsdom does not fire.
async function write(text: string) {
	const field = await screen.findByRole("textbox", {
		name: "Message your agents",
	});
	const { editor } = field as HTMLElement & {
		editor?: { commands: { insertContent: (text: string) => void } };
	};
	act(() => editor?.commands.insertContent(text));
	return field;
}

test("a new session tells the computer its project before any work starts", async () => {
	const router = renderAt("/studio/agents");
	expect(
		await screen.findByRole("heading", { name: "What should Juno work on?" }),
	).toBeTruthy();
	fireEvent.click(await screen.findByRole("button", { name: "Agent: Juno" }));
	const choices = await screen.findAllByRole("menuitemradio");
	expect(choices.map((choice) => choice.textContent)).toEqual([
		expect.stringContaining("Juno"),
		expect.stringContaining("Rover"),
	]);
	fireEvent.click(choices[1] as HTMLElement);
	await screen.findByRole("heading", { name: "What should Rover work on?" });
	expect(
		await screen.findByRole("button", { name: "Project: shop" }),
	).toBeTruthy();
	expect(await screen.findByText("main · 2 changes")).toBeTruthy();
	const list = within(screen.getByRole("complementary", { name: "Sessions" }));
	const draft = list.getByRole("link", { name: "Untitled" });
	expect(draft.getAttribute("aria-current")).toBe("page");
	expect(draft.textContent).toContain("shop");

	const order: string[] = [];
	desktop.saveSessionSetup.mockImplementation(async () => {
		order.push("computer");
	});
	vi.mocked(api.sessions.start).mockImplementation(async () => {
		order.push("server");
	});
	const field = await write("Speed up the checkout");
	fireEvent.keyDown(field, { key: "Enter" });
	await waitFor(() => expect(order).toEqual(["computer", "server"]));
	const [started] = vi.mocked(api.sessions.start).mock.calls[0] ?? [];
	expect(started).toMatchObject({
		agentId: rover.memberId,
		project: "shop",
		body: "Speed up the checkout",
	});
	expect(desktop.saveSessionSetup).toHaveBeenCalledWith(started?.sessionId, {
		project: "/code/shop",
		access: "auto",
	});
	await waitFor(() =>
		expect(router.state.location.pathname).toBe(
			`/studio/agents/${started?.sessionId}`,
		),
	);
});

test("a session reads like a channel and shows the work behind a reply", async () => {
	vi.mocked(api.sessions.steps).mockResolvedValue([
		{ kind: "command", text: "npm test" },
		{ kind: "edit", text: "src/cart.js" },
	]);
	renderAt(`/studio/agents/${id}`);
	const log = within(await screen.findByRole("log", { name: session.title }));
	expect(log.getByText("The checkout is slow")).toBeTruthy();
	expect(screen.queryByRole("link", { name: "Untitled" })).toBeNull();
	expect(log.getByRole("button", { name: "@Rover" })).toBeTruthy();
	expect(log.queryByText("npm test")).toBeNull();
	fireEvent.click(
		log.getByRole("button", { name: /Worked for 1m 12s · 2 steps/ }),
	);
	expect(await log.findByText("npm test")).toBeTruthy();
	expect(log.getByText("src/cart.js")).toBeTruthy();
});

test("running work shows its steps and can be stopped", async () => {
	vi.mocked(api.sessions.get).mockResolvedValue({
		...detail,
		state: "working",
		runs: [
			{
				id: runId,
				agentId: juno.memberId,
				startedAt: Date.now() - 5000,
				steps: Array.from({ length: 9 }, (_, i) => ({
					kind: "read" as const,
					text: `file-${i}`,
				})),
			},
			{
				id: "4f0e0d0c-0b0a-4908-8706-050403020100",
				agentId: rover.memberId,
				startedAt: null,
				steps: [],
			},
		],
	});
	vi.mocked(api.sessions.stop).mockResolvedValue();
	renderAt(`/studio/agents/${id}`);
	const work = within(
		await screen.findByRole("article", { name: "Juno is working" }),
	);
	expect(work.queryByText("file-2")).toBeNull();
	expect(work.getByText("file-8")).toBeTruthy();
	fireEvent.click(work.getByRole("button", { name: "Show 3 earlier steps" }));
	expect(work.getByText("file-0")).toBeTruthy();
	expect(
		screen.getByText("Starts when TownSqr is open on your computer"),
	).toBeTruthy();
	fireEvent.click(screen.getByRole("button", { name: "Stop working" }));
	await waitFor(() =>
		expect(api.sessions.stop).toHaveBeenCalledWith({
			organizationId: workspace.id,
			sessionId: id,
		}),
	);
});

test("a message keeps its draft when it cannot be sent", async () => {
	vi.spyOn(console, "error").mockImplementation(() => {});
	renderAt(`/studio/agents/${id}`);
	vi.mocked(api.sessions.send).mockRejectedValueOnce(new Error("offline"));
	const field = await write("Add a test");
	fireEvent.keyDown(field, { key: "Enter", shiftKey: true });
	expect(api.sessions.send).not.toHaveBeenCalled();
	fireEvent.click(screen.getByRole("button", { name: "Send" }));
	expect(
		await screen.findByText("Could not send. Your draft is still here."),
	).toBeTruthy();
	expect(field.textContent).toContain("Add a test");
	vi.mocked(api.sessions.send).mockResolvedValueOnce();
	fireEvent.click(screen.getByRole("button", { name: "Send" }));
	await waitFor(() => expect(field.textContent).not.toContain("Add a test"));
});

test("access and caffeine mode are set on this computer", async () => {
	renderAt(`/studio/agents/${id}`);
	fireEvent.click(await screen.findByRole("button", { name: "Access: Auto" }));
	fireEvent.click(
		await screen.findByRole("menuitemradio", { name: /Full access/ }),
	);
	expect(
		await screen.findByRole("button", { name: "Access: Full access" }),
	).toBeTruthy();
	expect(desktop.saveSessionSetup).toHaveBeenCalledWith(id, {
		project: "/code/shop",
		access: "full",
	});
	const caffeine = screen.getByRole("button", { name: "Caffeine mode" });
	expect(caffeine.getAttribute("aria-pressed")).toBe("false");
	fireEvent.click(caffeine);
	expect(desktop.setCaffeine).toHaveBeenCalledWith(true);
	const [heard] = desktop.onCaffeine.mock.calls.at(-1) as unknown as [
		(on: boolean) => void,
	];
	act(() => heard(true));
	await waitFor(() =>
		expect(caffeine.getAttribute("aria-pressed")).toBe("true"),
	);
});

test("a browser can follow a session but has no folders to choose", async () => {
	delete window.townsqrDesktop;
	renderAt(`/studio/agents/${id}`);
	await screen.findByRole("log", { name: session.title });
	expect(screen.getAllByText("shop").length).toBeGreaterThan(0);
	expect(screen.queryByRole("button", { name: /^Project:/ })).toBeNull();
	expect(screen.queryByRole("button", { name: /^Access:/ })).toBeNull();
	expect(screen.queryByRole("button", { name: "Caffeine mode" })).toBeNull();
});

test("the sidebar counts unread sessions and opening one reads it", async () => {
	vi.mocked(api.sessions.list).mockResolvedValue([
		{ ...session, unread: true },
	]);
	vi.mocked(api.sessions.get).mockResolvedValue({ ...detail, unread: true });
	vi.mocked(api.sessions.markRead).mockResolvedValue();
	renderAt(`/studio/agents/${id}`);
	expect(
		await screen.findByRole("link", { name: "Agents, 1 unread" }),
	).toBeTruthy();
	await waitFor(() =>
		expect(api.sessions.markRead).toHaveBeenCalledWith({
			organizationId: workspace.id,
			sessionId: id,
		}),
	);
});

function withoutAgents() {
	vi.mocked(api.workspaces.people).mockResolvedValue([ana, scout]);
	vi.mocked(api.sessions.list).mockResolvedValue([]);
}

test("a browser without agents offers the desktop app over the blurred tab", async () => {
	delete window.townsqrDesktop;
	vi.stubGlobal("navigator", {
		...window.navigator,
		userAgent: "Safari",
		platform: "MacIntel",
		maxTouchPoints: 0,
	});
	withoutAgents();
	renderAt("/studio/agents");
	const dialog = within(
		await screen.findByRole("dialog", { name: "Hand over real work" }),
	);
	expect(
		dialog.getByRole("link", { name: "Download for Mac" }).getAttribute("href"),
	).toMatch(/Townsqr-arm64\.dmg$/);
	expect(dialog.queryByText(/Intel/)).toBeNull();
	fireEvent.click(dialog.getByRole("button", { name: "Close" }));
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(
		screen.getByRole("heading", { name: "Get the app to bring your agents" }),
	).toBeTruthy();
	expect(
		screen.getByRole("link", { name: "Download for Mac" }).getAttribute("href"),
	).toMatch(/Townsqr-arm64\.dmg$/);
	expect(screen.queryByText("Untitled")).toBeNull();
	expect(
		screen.queryByRole("complementary", { name: "Desktop app" }),
	).toBeNull();
	fireEvent.click(screen.getByRole("link", { name: "Agents" }));
	expect(await screen.findByRole("dialog")).toBeTruthy();
});

test("the desktop app offers to add the first agent instead", async () => {
	withoutAgents();
	renderAt("/studio/agents");
	const dialog = within(await screen.findByRole("dialog"));
	for (let i = 0; i < 3; i++)
		fireEvent.click(dialog.getByRole("button", { name: "Next" }));
	expect(dialog.queryByRole("button", { name: "Next" })).toBeNull();
	expect(
		dialog
			.getByRole("link", { name: "Add your first agent" })
			.getAttribute("href"),
	).toBe("/studio/settings/agents");
	expect(dialog.queryByText(/Download/)).toBeNull();
});

test("the browser's sidebar offers the app until it is closed", async () => {
	delete window.townsqrDesktop;
	withoutAgents();
	renderAt("/studio");
	const card = within(
		await screen.findByRole("complementary", { name: "Desktop app" }),
	);
	fireEvent.click(card.getByRole("button", { name: "Dismiss" }));
	expect(
		screen.queryByRole("complementary", { name: "Desktop app" }),
	).toBeNull();
	cleanup();
	renderAt("/studio");
	await screen.findByRole("link", { name: "Agents" });
	expect(
		screen.queryByRole("complementary", { name: "Desktop app" }),
	).toBeNull();
	localStorage.clear();
});

test("someone with agents is not nagged, only reminded while they are offline", async () => {
	delete window.townsqrDesktop;
	renderAt("/studio/agents");
	expect(
		await screen.findByText(/Juno starts when TownSqr is open/),
	).toBeTruthy();
	expect(screen.queryByRole("dialog")).toBeNull();
	expect(
		screen.queryByRole("complementary", { name: "Desktop app" }),
	).toBeNull();
	fireEvent.click(screen.getByRole("button", { name: "Get the app" }));
	expect(await screen.findByRole("dialog")).toBeTruthy();
});

test("agent settings in a browser offer the app at once, unless there are agents to manage", async () => {
	delete window.townsqrDesktop;
	renderAt("/studio/settings/agents");
	await screen.findByText("Juno");
	expect(screen.queryByRole("dialog")).toBeNull();
	cleanup();
	withoutAgents();
	renderAt("/studio/settings/agents");
	expect(
		await screen.findByRole("dialog", { name: "Hand over real work" }),
	).toBeTruthy();
});

test("who can see a session is explained behind the info button", async () => {
	renderAt(`/studio/agents/${id}`);
	const info = await screen.findByRole("button", { name: "About sessions" });
	expect(screen.queryByText(/Only you can see a session/)).toBeNull();
	fireEvent.click(info);
	expect(await screen.findByText(/Only you can see a session/)).toBeTruthy();
});

test("the first visit opens a tour of what agents can do, once", async () => {
	localStorage.clear();
	renderAt("/studio/agents");
	const dialog = within(
		await screen.findByRole("dialog", { name: "Hand over real work" }),
	);
	fireEvent.click(dialog.getByRole("button", { name: "Next" }));
	await screen.findByRole("dialog", { name: "Let them work together" });
	fireEvent.keyDown(dialog.getByRole("button", { name: "Next" }), {
		key: "ArrowLeft",
	});
	await screen.findByRole("dialog", { name: "Hand over real work" });
	for (let i = 0; i < 3; i++)
		fireEvent.click(dialog.getByRole("button", { name: "Next" }));
	fireEvent.click(dialog.getByRole("button", { name: "Pause the animation" }));
	expect(
		dialog.getByRole("button", { name: "Play the animation" }),
	).toBeTruthy();
	fireEvent.click(dialog.getByRole("button", { name: "Start working" }));
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	cleanup();

	renderAt("/studio/agents");
	fireEvent.click(
		await screen.findByRole("button", { name: "About sessions" }),
	);
	expect(screen.queryByText("Hand over real work")).toBeNull();
	fireEvent.click(
		await screen.findByRole("button", { name: "See what agents can do" }),
	);
	expect(
		await screen.findByRole("dialog", { name: "Hand over real work" }),
	).toBeTruthy();
});
