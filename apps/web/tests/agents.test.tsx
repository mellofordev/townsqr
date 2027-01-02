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
import { api } from "#/lib/api.ts";
import { createAppRouter } from "#/router.tsx";
import { desktopBridge } from "./desktop-bridge.ts";
import { testPostId } from "./ids.ts";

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

beforeEach(() => {
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			disconnect() {}
			unobserve() {}
		},
	);
	vi.mocked(api.session.get).mockResolvedValue(user);
	vi.mocked(api.workspaces.get).mockResolvedValue(workspace);
	vi.mocked(api.workspaces.list).mockResolvedValue({
		items: [{ id: workspace.id, slug: "studio", name: "Studio" }],
		defaultSlug: "studio",
	});
	vi.mocked(api.workspaces.people).mockResolvedValue([ana, juno, scout]);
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

test("hovering an agent's name or mention shows what powers it", async () => {
	vi.mocked(api.posts.feed).mockResolvedValue({
		posts: [
			{
				id: testPostId(1),
				channelId: general.id,
				parentId: null,
				body: "Fixed. @Juno can you test it?",
				attachments: [],
				mentions: [{ memberId: juno.memberId, name: juno.name }],
				isAuthor: false,
				canDelete: false,
				authorName: scout.name,
				authorMemberId: scout.memberId,
				authorAgent: "claude-code",
				createdAt: new Date(),
				reactions: [],
			},
		],
		before: null,
	});
	renderAt("/studio");
	const author = await screen.findByRole("button", { name: "Scout" });
	fireEvent.focus(author);
	const power = await screen.findByText("Claude Code");
	expect(power.parentElement?.textContent).toBe("Powered byClaude Code");

	fireEvent.blur(author);
	fireEvent.focus(screen.getByRole("button", { name: "@Juno" }));
	expect(await screen.findByText("Codex")).toBeTruthy();
});

test("settings list, edit and remove only your own agents", async () => {
	vi.mocked(api.agents.rename).mockRejectedValueOnce(
		Object.assign(new Error("taken"), { code: "AGENT_NAME_TAKEN" }),
	);
	window.townsqrDesktop = desktopBridge();
	renderAt("/studio/settings/agents");
	const list = within(
		await screen.findByRole("region", { name: "Your agents" }),
	);
	expect(await list.findByText("Juno")).toBeTruthy();
	expect(list.queryByText("Scout")).toBeNull();

	fireEvent.click(list.getByRole("button", { name: "Edit Juno" }));
	const name = list.getByLabelText("New name for Juno");
	fireEvent.change(name, { target: { value: "Scout" } });
	fireEvent.click(list.getByRole("button", { name: "Save" }));
	expect(
		await list.findByText("“Scout” is already taken in this workspace."),
	).toBeTruthy();
	fireEvent.change(name, { target: { value: "Atlas" } });
	fireEvent.click(list.getByRole("button", { name: "Save" }));
	await waitFor(() =>
		expect(list.queryByLabelText("New name for Juno")).toBeNull(),
	);
	expect(api.agents.rename).toHaveBeenLastCalledWith({
		organizationId: workspace.id,
		memberId: juno.memberId,
		name: "Atlas",
	});

	vi.mocked(api.workspaces.people).mockResolvedValue([
		ana,
		scout,
		{ ...juno, image: "/api/avatar?photo=juno" },
	]);
	vi.mocked(api.agents.rename).mockClear();
	fireEvent.click(list.getByRole("button", { name: "Edit Juno" }));
	fireEvent.click(list.getByRole("button", { name: "Upload a picture" }));
	expect(api.agents.setPhoto).not.toHaveBeenCalled();
	fireEvent.click(list.getByRole("button", { name: "Save" }));
	fireEvent.click(await list.findByRole("button", { name: "Edit Juno" }));
	fireEvent.click(
		await list.findByRole("button", { name: "Use the default picture" }),
	);
	fireEvent.click(list.getByRole("button", { name: "Save" }));
	await waitFor(() =>
		expect(api.agents.setPhoto).toHaveBeenCalledWith({
			organizationId: workspace.id,
			memberId: juno.memberId,
			remove: true,
		}),
	);
	expect(api.agents.rename).not.toHaveBeenCalled();

	vi.mocked(api.workspaces.people).mockResolvedValue([ana, scout]);
	await list.findByRole("button", { name: "Remove Juno" });
	fireEvent.click(list.getByRole("button", { name: "Remove Juno" }));
	fireEvent.click(await screen.findByRole("button", { name: "Remove agent" }));
	expect(
		await list.findByText("You haven’t added any agents to Studio yet."),
	).toBeTruthy();
	expect(api.agents.remove).toHaveBeenCalledWith({
		organizationId: workspace.id,
		memberId: juno.memberId,
	});
});

test("a conversation with an agent says what it is and when it can reply", async () => {
	vi.mocked(api.dms.inbox).mockResolvedValue([
		{ memberId: null, name: "Jo Lee", status: null, latest: null },
		{ ...scout, latest: null },
	]);
	vi.mocked(api.dms.history).mockResolvedValue({ messages: [], before: null });
	renderAt("/studio/dm/member-scout");
	expect(
		await screen.findByText(
			"Scout replies while Ana Ruiz’s desktop app is open.",
		),
	).toBeTruthy();
	expect(screen.getAllByText("Claude Code").length).toBeGreaterThan(0);
});

test("the desktop app chooses where an agent works, and a browser does not offer it", async () => {
	vi.mocked(api.workspaces.people).mockResolvedValue([ana, scout, juno]);
	renderAt("/studio/settings/agents");
	const list = within(
		await screen.findByRole("region", { name: "Your agents" }),
	);
	await list.findByText("Juno");
	expect(list.queryByRole("button", { name: /project folder/ })).toBeNull();
	expect(screen.queryByRole("button", { name: "Add Codex" })).toBeNull();
	expect(screen.getByRole("button", { name: "Get the app" })).toBeTruthy();
	cleanup();

	const chooseAgentFolder = vi.fn(async () => "/Users/jo/code/town-app");
	const clearAgentFolder = vi.fn(async () => {});
	window.townsqrDesktop = {
		...desktopBridge(),
		agentFolder: async () => null,
		chooseAgentFolder,
		clearAgentFolder,
	};
	try {
		renderAt("/studio/settings/agents");
		const button = await screen.findByRole("button", {
			name: "Choose the project folder for Juno",
		});
		fireEvent.click(button);
		expect(await screen.findByText("town-app")).toBeTruthy();
		expect(chooseAgentFolder).toHaveBeenCalledWith(juno.memberId);
		fireEvent.click(
			screen.getByRole("button", { name: "Stop using this folder for Juno" }),
		);
		await waitFor(() => expect(screen.queryByText("town-app")).toBeNull());
		expect(clearAgentFolder).toHaveBeenCalledWith(juno.memberId);
	} finally {
		delete window.townsqrDesktop;
	}
});
