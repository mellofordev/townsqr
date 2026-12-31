// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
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
import { workspaceKeys } from "@townsqr/client/query-keys";
import { openRoomSocket } from "@townsqr/client/room-socket";
import { channelId, workspaceId } from "@townsqr/contract/model";
import type { Change } from "@townsqr/contract/sync";
import type { Workspace } from "@townsqr/contract/workspace";
import { Toaster } from "sonner";
import { afterEach, expect, test, vi } from "vitest";
import { NameForm } from "#/features/settings/name-form.tsx";
import { api } from "#/lib/api.ts";
import { authClient } from "#/lib/auth-client.ts";
import { createAppRouter } from "#/router.tsx";
import { draftOf, stubEditorLayout, typeInto } from "./editor.ts";
import { testMessageId, testPostId } from "./ids.ts";

stubEditorLayout();

vi.mock("#/lib/api.ts", async () => (await import("./api-mock.ts")).apiModule);
vi.mock("@townsqr/client/room-socket", () => ({
	openRoomSocket: vi.fn(() => ({
		close: vi.fn(),
		isOpen: () => true,
		send: vi.fn(),
	})),
}));
vi.mock("#/lib/auth-client.ts", () => ({
	authClient: {
		updateUser: vi.fn(async () => ({ error: { message: "Offline" } })),
		revokeOtherSessions: vi.fn(async () => ({ error: null })),
		changePassword: vi.fn(async () => ({ error: null })),
		signOut: vi.fn(async () => ({ error: { message: "Offline" } })),
	},
}));

const getWorkspaceSummary = vi.mocked(api.workspaces.get);
const listFiles = vi.mocked(api.posts.files);
const searchOntology = vi.mocked(api.ontology.search);
const getDirectInbox = vi.mocked(api.dms.inbox);
const getDirectMessages = vi.mocked(api.dms.history);
const getFeed = vi.mocked(api.posts.feed);

let seq = 0;
function live(change: Change) {
	seq += 1;
	return { type: "change" as const, seq, change };
}
const workspaceChanged = live.bind(null, { kind: "workspace.changed" });
function socketSends(index = 0) {
	return vi.mocked(openRoomSocket).mock.results[index]?.value.send.mock
		.calls as unknown[][];
}
const getAccountInfo = vi.mocked(api.account.get);
const updateAvatar = vi.mocked(api.account.setAvatar);

const user = {
	id: "member",
	memberId: "member-jo",
	name: "Jo Lee",
	email: "jo@example.com",
	presence: { away: false, status: null },
};
const general = {
	id: channelId.parse("channel-1"),
	name: "General",
	slug: "general",
	restricted: false,
	icon: null,
};
function renderWorkspace(
	role: Workspace["role"],
	{
		hasPassword = true,
		url = "/studio/files",
		ownedWorkspaces = [] as { slug: string; name: string }[],
	} = {},
) {
	vi.spyOn(window, "scrollTo").mockImplementation(() => {});
	const workspace: Workspace = {
		channels: [general],
		user,
		name: "Studio",
		slug: "studio",
		role,
		id: workspaceId.parse("studio"),
		canManageWorkspace: role !== "member",
		inviteCode: role === "member" ? null : "BETA123",
	};
	getWorkspaceSummary.mockResolvedValue(workspace);
	vi.mocked(api.session.get).mockResolvedValue(user);
	vi.mocked(api.workspaces.list).mockResolvedValue({
		items: [
			{ id: workspaceId.parse("studio"), slug: "studio", name: "Studio" },
			{ id: workspaceId.parse("alt"), slug: "alt", name: "Other" },
		],
		defaultSlug: "studio",
	});
	listFiles.mockResolvedValue({ sources: [], before: null });
	searchOntology.mockResolvedValue({
		nodes: [],
		before: null,
		semantic: false,
	});
	vi.mocked(api.ontology.catchUp).mockResolvedValue({
		since: new Date(),
		forYou: [],
	});
	vi.mocked(api.ontology.markSeen).mockResolvedValue();
	getDirectInbox.mockResolvedValue([]);
	getFeed.mockResolvedValue({ posts: [], before: null });
	vi.mocked(api.notifications.list).mockResolvedValue({
		items: [],
		before: null,
		unread: 0,
	});
	vi.mocked(api.notifications.preferences).mockResolvedValue([]);
	getAccountInfo.mockResolvedValue({
		createdAt: new Date(),
		hasGoogle: !hasPassword,
		hasPassword,
		ownedWorkspaces,
	});
	const router = createAppRouter();
	router.update({
		context: router.options.context,
		history: createMemoryHistory({ initialEntries: [url] }),
	});
	const { queryClient } = router.options.context;
	render(<RouterProvider router={router} />);
	return { workspace, queryClient, router };
}

afterEach(() => {
	cleanup();
	document.documentElement.classList.remove("dark");
	localStorage.removeItem("townsqr-theme");
	vi.clearAllMocks();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
});

test.each([
	"/studio",
	"/studio/files",
	"/studio/dm",
	"/studio/ontology",
	"/studio/settings/account",
])("refreshes the active workspace on %s when the room changes", async (url) => {
	if (url === "/studio/ontology") vi.stubEnv("VITE_ENABLE_ONTOLOGY", "true");
	const { workspace } = renderWorkspace("member", { url });
	const workspaceControl = (name: string) =>
		url.includes("/settings/")
			? screen.findByRole("main").then((main) => within(main).findByText(name))
			: screen.findByRole("button", { name: `${name} workspace` });
	await workspaceControl("Studio");
	getWorkspaceSummary.mockResolvedValue({
		...workspace,
		name: "Updated",
	});
	const room = vi.mocked(openRoomSocket).mock.calls[0]?.[0];
	room?.onEvent(workspaceChanged());
	expect(await workspaceControl("Updated")).toBeTruthy();
	expect(openRoomSocket).toHaveBeenCalledTimes(1);
});

test("a live channel rename preserves the open thread and comment anchor", async () => {
	const { workspace, router } = renderWorkspace("member", {
		url: `/studio/channels/general/posts/${testPostId(12)}#comment-${testPostId(14)}`,
	});
	await screen.findByText("#General", { selector: "span" });
	const room = vi.mocked(openRoomSocket).mock.calls[0]?.[0];
	expect(socketSends()).toContainEqual([
		{ type: "subscribe", channelId: general.id },
	]);
	getWorkspaceSummary.mockResolvedValue({
		...workspace,
		channels: [{ ...general, name: "News", slug: "news" }],
	});
	room?.onEvent(workspaceChanged());
	await waitFor(() =>
		expect(router.state.location.href).toBe(
			`/studio/channels/news/posts/${testPostId(12)}#comment-${testPostId(14)}`,
		),
	);
	expect(await screen.findByText("#News", { selector: "span" })).toBeTruthy();
	expect(openRoomSocket).toHaveBeenCalledTimes(1);
});

test("channel access loss takes the reader back to the workspace feed", async () => {
	const { workspace, router } = renderWorkspace("member", {
		url: "/studio/channels/general",
	});
	await screen.findByRole("heading", { name: "General" });
	getWorkspaceSummary.mockResolvedValue({
		...workspace,
		channels: [],
	});
	vi.mocked(openRoomSocket).mock.calls[0]?.[0].onEvent(workspaceChanged());
	await screen.findByRole("heading", { name: "Feed" });
	expect(router.state.location.pathname).toBe("/studio");
	expect(socketSends().at(-1)).toEqual([
		{ type: "subscribe", channelId: null },
	]);
	expect(openRoomSocket).toHaveBeenCalledTimes(1);
});

test("Files hides a revoked channel even if its previous page is still cached", async () => {
	const id = testPostId(15);
	const response = {
		before: null,
		sources: [
			{
				id,
				threadId: id,
				replyTo: null,
				authoredBy: { name: user.name, memberId: user.id },
				createdAt: new Date(),
				attachments: [
					{ id: "document", name: "plan.pdf", preview: null, size: 24 },
				],
				inChannel: general,
			},
		],
	};
	listFiles.mockResolvedValueOnce(response).mockResolvedValueOnce(response);
	const { workspace } = renderWorkspace("member");
	await screen.findByTitle("plan.pdf");
	getWorkspaceSummary.mockResolvedValue({
		...workspace,
		channels: [],
	});
	vi.mocked(openRoomSocket).mock.calls[0]?.[0].onEvent(workspaceChanged());
	await screen.findByText("No files yet");
	expect(screen.queryByTitle("plan.pdf")).toBeNull();
	expect(listFiles).toHaveBeenCalledTimes(2);
});

test.each([
	"/studio/ontology",
	"/studio/ontology/example?kind=file",
])("locked ontology redirects %s before querying knowledge", async (url) => {
	vi.stubEnv("VITE_ENABLE_ONTOLOGY", undefined);
	const { router } = renderWorkspace("member", { url });
	await screen.findByRole("navigation", { name: "Workspace" });
	await waitFor(() => expect(router.state.location.href).toBe("/studio"));
	expect(screen.queryByRole("link", { name: "Ontology" })).toBeNull();
	expect(searchOntology).not.toHaveBeenCalled();
	expect(api.ontology.catchUp).not.toHaveBeenCalled();
	expect(api.ontology.node).not.toHaveBeenCalled();
});

test("the sidebar stays mounted across pages without a collapse button", async () => {
	vi.stubEnv("VITE_ENABLE_ONTOLOGY", "true");
	renderWorkspace("member", { url: "/studio" });
	const navigation = await screen.findByRole("navigation", {
		name: "Workspace",
	});
	expect(
		screen.queryByRole("button", { name: /^(show|hide) sidebar$/i }),
	).toBeNull();
	expect(screen.getByRole("button", { name: "Open navigation" })).toBeTruthy();
	fireEvent.click(screen.getByRole("link", { name: "Ontology" }));
	await screen.findByRole("heading", { name: "Ontology" });
	expect(screen.getByRole("navigation", { name: "Workspace" })).toBe(
		navigation,
	);
	expect(searchOntology).toHaveBeenCalledOnce();
	expect(getWorkspaceSummary).toHaveBeenCalledOnce();
	expect(openRoomSocket).toHaveBeenCalledOnce();
});

test("a late response cannot replace a newer destination or reset channel navigation", async () => {
	vi.stubEnv("VITE_ENABLE_ONTOLOGY", "true");
	let finish = () => {};
	const gate = new Promise<void>((resolve) => {
		finish = resolve;
	});
	searchOntology.mockImplementationOnce(async () => {
		await gate;
		return { nodes: [], before: null, semantic: false };
	});
	const { router } = renderWorkspace("member", { url: "/studio" });
	const navigation = await screen.findByRole("navigation", {
		name: "Workspace",
	});
	const channels = within(navigation).getByRole("button", { name: "Channels" });
	fireEvent.click(channels);
	fireEvent.click(screen.getByRole("link", { name: "Ontology" }));
	await waitFor(() => expect(searchOntology).toHaveBeenCalledOnce());
	fireEvent.click(screen.getByRole("link", { name: "Files" }));
	await screen.findByRole("heading", { name: "Files" });
	await act(async () => {
		finish();
		await searchOntology.mock.results[0]?.value;
	});
	expect(router.state.location.pathname).toBe("/studio/files");
	expect(screen.getByRole("heading", { name: "Files" })).toBeTruthy();
	expect(screen.getByRole("navigation", { name: "Workspace" })).toBe(
		navigation,
	);
	expect(channels.getAttribute("aria-expanded")).toBe("false");
	expect(screen.queryByRole("status", { name: "Loading page" })).toBeNull();
});

test.each([
	{ refresh: [3, 4], expected: [1, 2, 3, 4] },
	{ refresh: [7, 8], expected: [7, 8] },
])("DM pagination reconciles an incoming page with messages $refresh", async ({
	refresh,
	expected,
}) => {
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe(element: Element) {
				// Base UI measures the scroll area after layout animations settle.
				element.getAnimations ??= () => [];
			}
			disconnect() {}
		},
	);
	const people = [
		{
			memberId: "bea",
			name: "Bea",
			image: undefined,
			status: null,
			latest: null,
		},
	];
	getDirectInbox.mockResolvedValueOnce(people).mockResolvedValueOnce(people);
	function page(ids: number[], before?: number) {
		return {
			before: before === undefined ? null : testMessageId(before),
			messages: ids.map((id) => ({
				id: testMessageId(id),
				body: `Message ${id}`,
				createdAt: new Date(id),
				mine: false,
			})),
		};
	}
	let release = () => {};
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	getDirectMessages
		.mockResolvedValueOnce(page([2, 3], 2))
		.mockImplementationOnce(async () => {
			await gate;
			return page([1]);
		})
		.mockResolvedValueOnce(page(refresh, refresh[0]));
	renderWorkspace("member", { url: "/studio/dm/bea" });
	fireEvent.click(
		await screen.findByRole("button", { name: "Load earlier messages" }),
	);
	await waitFor(() =>
		expect(getDirectMessages).toHaveBeenCalledWith({
			organizationId: "studio",
			peerId: "bea",
			before: testMessageId(2),
		}),
	);
	vi.mocked(openRoomSocket).mock.calls[0]?.[0].onEvent({
		type: "reset",
		seq: 1,
	});
	await screen.findByText(`Message ${refresh[1]}`);
	await act(async () => {
		release();
	});
	const log = within(screen.getByRole("log"));
	await waitFor(() =>
		expect(
			log.queryByRole("button", { name: "Load earlier messages", busy: true }),
		).toBeNull(),
	);
	await waitFor(() =>
		expect(
			log.getAllByText(/^Message \d+$/).map((row) => row.textContent),
		).toEqual(expected.map((id) => `Bea Message ${id}`)),
	);
});

test("account tabs share a query and the theme switch follows changes from other tabs", async () => {
	renderWorkspace("member", { url: "/studio/settings/account" });
	const toggle = await screen.findByRole("switch", { name: "Dark mode" });
	fireEvent.click(toggle);
	expect(document.documentElement.classList.contains("dark")).toBe(true);
	expect(localStorage.getItem("townsqr-theme")).toBe("dark");
	fireEvent(
		window,
		new StorageEvent("storage", { key: "townsqr-theme", newValue: "light" }),
	);
	await waitFor(() =>
		expect(toggle.getAttribute("aria-checked")).toBe("false"),
	);
	expect(document.documentElement.classList.contains("dark")).toBe(false);
	fireEvent.click(screen.getByRole("link", { name: "Sign-in and security" }));
	await screen.findByRole("button", { name: "Change password" });
	expect(getAccountInfo).toHaveBeenCalledOnce();
});

const accountMenu = () => screen.findByRole("button", { name: /^Account: / });

test("profile details and sign out stay inside the menu, with a retry after a failed sign out", async () => {
	renderWorkspace("member");
	const trigger = await accountMenu();
	expect(screen.queryByText(user.email)).toBeNull();
	expect(screen.queryByText("Sign out")).toBeNull();
	fireEvent.click(trigger);
	expect(await screen.findByText(user.email)).toBeTruthy();
	expect(within(screen.getByRole("menu")).getByText(user.name)).toBeTruthy();
	expect(screen.queryByRole("menuitem", { name: "Invite people" })).toBeNull();
	expect(
		screen.queryByRole("menuitem", { name: "Workspace settings" }),
	).toBeNull();
	expect(authClient.signOut).not.toHaveBeenCalled();

	const logout = screen.getByRole("menuitem", { name: "Sign out" });
	fireEvent.click(logout);
	expect(
		(await screen.findByText("Could not sign out. Try again.")).closest(
			'[data-type="error"]',
		),
	).toBeTruthy();
	expect(authClient.signOut).toHaveBeenCalledTimes(1);
	expect(logout.getAttribute("aria-disabled")).not.toBe("true");

	fireEvent.keyDown(logout, { key: "Escape" });
	await waitFor(() => expect(screen.queryByText(user.email)).toBeNull());
});

test("profile settings show the workspace role and preserve a failed display name edit", async () => {
	renderWorkspace("admin");
	fireEvent.click(
		await screen.findByRole("button", { name: "Studio workspace" }),
	);
	const workspaceMenu = within(await screen.findByRole("menu"));
	expect(
		workspaceMenu
			.getByRole("menuitem", { name: "Workspace settings" })
			.getAttribute("href"),
	).toBe("/studio/settings/workspace");
	expect(
		workspaceMenu.getByRole("menuitem", { name: "Invite people" }),
	).toBeTruthy();
	expect(workspaceMenu.queryByText("Account settings")).toBeNull();
	fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
	await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
	fireEvent.click(await accountMenu());
	const menu = within(await screen.findByRole("menu"));
	expect(menu.queryByText("Studio")).toBeNull();
	expect(menu.queryByText("admin")).toBeNull();
	expect(menu.queryByText("Workspace settings")).toBeNull();
	const theme = screen.getByRole("menuitemcheckbox", { name: "Dark mode" });
	fireEvent.click(theme);
	expect(document.documentElement.classList.contains("dark")).toBe(true);
	fireEvent.click(theme);
	expect(document.documentElement.classList.contains("dark")).toBe(false);
	const settings = screen.getByRole("menuitem", { name: "Account settings" });
	expect(settings.getAttribute("href")).toBe("/studio/settings/account");
	fireEvent.click(settings);
	const name = await screen.findByLabelText("Display name");
	expect(screen.queryByRole("dialog")).toBeNull();
	expect(screen.getByText(user.email)).toBeTruthy();
	expect(screen.getByText("Studio")).toBeTruthy();
	expect(screen.getByText("admin")).toBeTruthy();
	const save = screen.getByRole("button", { name: "Save changes" });
	expect(save.hasAttribute("disabled")).toBe(true);
	fireEvent.change(name, { target: { value: "  " } });
	expect(save.hasAttribute("disabled")).toBe(true);
	fireEvent.change(name, { target: { value: "  Jo Ray  " } });
	fireEvent.click(save);
	expect(
		(await screen.findByText(/Could not save/)).closest('[data-type="error"]'),
	).toBeTruthy();
	expect(authClient.updateUser).toHaveBeenCalledWith({ name: "Jo Ray" });
	expect(name).toHaveProperty("value", "  Jo Ray  ");
	expect(save.hasAttribute("disabled")).toBe(false);
});

test("account actions respect the sign-in method and can end other sessions", async () => {
	renderWorkspace("owner", { hasPassword: false });
	fireEvent.click(await accountMenu());
	fireEvent.click(
		await screen.findByRole("menuitem", { name: "Sign-in and security" }),
	);
	expect(await screen.findByText("Google")).toBeTruthy();
	expect(screen.queryByRole("button", { name: "Change password" })).toBeNull();
	fireEvent.click(screen.getByRole("button", { name: "Sign out others" }));
	expect(
		await screen.findByText("Signed out of all other sessions."),
	).toBeTruthy();
	expect(authClient.revokeOtherSessions).toHaveBeenCalledOnce();
	expect(authClient.signOut).not.toHaveBeenCalled();
});

test("password changes check confirmation and clear the form on success", async () => {
	renderWorkspace("member");
	fireEvent.click(await accountMenu());
	fireEvent.click(
		await screen.findByRole("menuitem", { name: "Sign-in and security" }),
	);
	fireEvent.click(
		await screen.findByRole("button", { name: "Change password" }),
	);
	const submit = screen.getByRole("button", { name: "Update password" });
	const fill = (label: string, value: string) =>
		fireEvent.change(screen.getByLabelText(label), { target: { value } });
	fill("Current password", "previous");
	fill("New password", "different");
	fill("Confirm new password", "mismatch");
	fireEvent.click(submit);
	expect(
		(await screen.findByText(/passwords don’t match/)).closest(
			'[data-type="error"]',
		),
	).toBeTruthy();
	expect(authClient.changePassword).not.toHaveBeenCalled();
	fill("Confirm new password", "different");
	fireEvent.click(submit);
	expect(await screen.findByText("Password changed.")).toBeTruthy();
	expect(screen.queryByLabelText("Current password")).toBeNull();
	expect(authClient.changePassword).toHaveBeenCalledWith({
		currentPassword: "previous",
		newPassword: "different",
	});
});

test("workspace menu offers switching and joining", async () => {
	renderWorkspace("member");
	fireEvent.click(
		await screen.findByRole("button", { name: "Studio workspace" }),
	);
	fireEvent.click(
		await screen.findByRole("menuitem", { name: "Switch workspace" }),
	);
	const submenu = within(
		await screen.findByRole("menu", { name: "Workspaces" }),
	);
	expect(submenu.getByRole("menuitem", { name: "Other" })).toBeTruthy();
	expect(
		submenu
			.getByRole("menuitem", { name: "Join workspace" })
			.getAttribute("href"),
	).toBe("/join");
});

test("the account menu sets away and a status that clears itself", async () => {
	const setPresence = vi.mocked(api.account.setPresence);
	setPresence.mockResolvedValueOnce({ away: true, status: null });
	renderWorkspace("member");
	fireEvent.click(await accountMenu());
	fireEvent.click(
		await screen.findByRole("menuitem", { name: "Set yourself as away" }),
	);
	expect(
		await screen.findByRole("button", { name: "Account: Jo Lee, away" }),
	).toBeTruthy();
	expect(setPresence).toHaveBeenCalledWith({ away: true });

	setPresence.mockImplementationOnce(async ({ status }) => ({
		away: true,
		status: status ?? null,
	}));
	fireEvent.click(await accountMenu());
	fireEvent.click(
		await screen.findByRole("menuitem", { name: "Set a status" }),
	);
	fireEvent.click(await screen.findByRole("button", { name: /In a meeting/ }));
	fireEvent.click(screen.getByRole("button", { name: "Clear after: 1 hour" }));
	fireEvent.click(
		await screen.findByRole("menuitemradio", { name: "30 minutes" }),
	);
	await screen.findByRole("button", { name: "Clear after: 30 minutes" });
	const before = Date.now();
	fireEvent.click(screen.getByRole("button", { name: "Save" }));
	expect(
		await screen.findByRole("button", {
			name: "Account: Jo Lee, away, In a meeting",
		}),
	).toBeTruthy();
	const status = setPresence.mock.lastCall?.[0].status;
	expect(status).toMatchObject({ emoji: "🗓️", text: "In a meeting" });
	expect(status?.clearAt).toBeGreaterThanOrEqual(before + 30 * 60_000);
	expect(status?.clearAt).toBeLessThan(before + 31 * 60_000);
});

test("profile has a photo picker, rejects non-images and links to security", async () => {
	renderWorkspace("member");
	fireEvent.click(await accountMenu());
	fireEvent.click(
		await screen.findByRole("menuitem", { name: "Account settings" }),
	);
	expect(
		await screen.findByRole("button", { name: "Upload photo" }),
	).toBeTruthy();
	expect(
		screen.queryByText(
			/Joined TownSqr|shared across all|Applies to this browser/,
		),
	).toBeNull();
	fireEvent.change(screen.getByLabelText("Profile picture"), {
		target: {
			files: [new File(["content"], "doc.txt", { type: "text/plain" })],
		},
	});
	expect(
		(await screen.findByText(/PNG/)).closest('[data-type="error"]'),
	).toBeTruthy();
	expect(updateAvatar).not.toHaveBeenCalled();
	fireEvent.click(screen.getByRole("link", { name: "Sign-in and security" }));
	expect(
		await screen.findByRole("button", { name: "Change password" }),
	).toBeTruthy();
	expect(screen.queryByLabelText("Display name")).toBeNull();
});

test("a slow save keeps its label, prevents repeats and updates one Sonner toast", async () => {
	let finish = () => {};
	const pending = new Promise<void>((resolve) => {
		finish = resolve;
	});
	const onSave = vi.fn(() => pending);
	render(
		<QueryClientProvider client={new QueryClient()}>
			<NameForm kind="workspace" value="Studio" onSave={onSave} />
			<Toaster theme="light" />
		</QueryClientProvider>,
	);
	const field = screen.getByLabelText("Workspace name");
	const save = screen.getByRole("button", { name: "Save changes" });
	fireEvent.change(field, { target: { value: "Linden" } });
	fireEvent.click(save);
	const loading = await screen.findByText(
		"Saving workspace name…",
		{},
		{ timeout: 2500 },
	);
	const toast = loading.closest("[data-sonner-toast]");
	expect(toast?.getAttribute("data-type")).toBe("loading");
	expect(save.getAttribute("aria-busy")).toBe("true");
	expect(save.textContent).toBe("Save changes");
	expect(save).toHaveProperty("disabled", true);
	expect(field).toHaveProperty("readOnly", true);
	fireEvent.click(save);
	expect(onSave).toHaveBeenCalledOnce();
	finish();
	const success = await screen.findByText("Workspace name updated.");
	expect(success.closest("[data-sonner-toast]")).toBe(toast);
	expect(toast?.getAttribute("data-type")).toBe("success");
	expect(success.closest("form")).toBeNull();
	expect(save.hasAttribute("aria-busy")).toBe(false);
});

test("a new post is written and published without leaving the current page", async () => {
	const create = vi.mocked(api.posts.create);
	create.mockResolvedValueOnce(testPostId(20));
	const { router } = renderWorkspace("member", { url: "/studio/activity" });
	await screen.findByRole("heading", { name: "Activity" });
	fireEvent.click(screen.getByRole("button", { name: "New post" }));
	typeInto(await screen.findByLabelText("Write a post"), "Hello town");
	expect(router.state.location.href).toBe("/studio/activity");
	fireEvent.click(screen.getByRole("button", { name: "Post" }));
	await waitFor(() =>
		expect(screen.queryByLabelText("Write a post")).toBeNull(),
	);
	expect(create).toHaveBeenCalledWith(
		expect.objectContaining({
			body: "Hello town",
			target: { kind: "channel", channelId: general.id },
		}),
	);
	expect(router.state.location.href).toBe("/studio/activity");
});

test("a live rename preserves the in-progress post for the same channel", async () => {
	const { workspace, router } = renderWorkspace("member", {
		url: "/studio/channels/general",
	});
	fireEvent.click(
		within(await screen.findByRole("main")).getByRole("button", {
			name: "New post",
		}),
	);
	const draft = await screen.findByLabelText("Write a post");
	typeInto(draft, "Keep this draft");
	expect(draftOf(draft)).toBe("Keep this draft");
	getWorkspaceSummary.mockResolvedValue({
		...workspace,
		channels: [{ ...general, name: "News", slug: "news" }],
	});
	vi.mocked(openRoomSocket).mock.calls[0]?.[0].onEvent(workspaceChanged());
	await waitFor(() =>
		expect(router.state.location.href).toBe("/studio/channels/news"),
	);
	expect(draftOf(await screen.findByLabelText("Write a post"))).toBe(
		"Keep this draft",
	);
});

test("a live rename preserves the thread's navigation and reply state", async () => {
	const { router, workspace } = renderWorkspace("member", {
		url: "/studio/channels/general",
	});
	await screen.findByRole("heading", { name: "General" });
	const state = { fromFeed: true, commentOn: testPostId(14) };
	await act(async () => {
		await router.navigate({
			to: "/$workspace/channels/$channelSlug/posts/$postId",
			params: {
				workspace: "studio",
				channelSlug: "general",
				postId: testPostId(12),
			},
			state,
		});
	});
	await screen.findByRole("heading", { name: "Post" });
	expect(router.state.location.state).toMatchObject(state);
	getWorkspaceSummary.mockResolvedValue({
		...workspace,
		channels: [{ ...general, name: "News", slug: "news" }],
	});
	vi.mocked(openRoomSocket).mock.calls.at(-1)?.[0].onEvent(workspaceChanged());
	await waitFor(() =>
		expect(router.state.location.href).toBe(
			`/studio/channels/news/posts/${testPostId(12)}`,
		),
	);
	expect(router.state.location.state).toMatchObject(state);
});

test.each([
	"/studio",
	"/studio/files",
])("a reset during the first read on %s is reconciled", async (url) => {
	let release = () => {};
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	const files = url === "/studio/files";
	if (files)
		listFiles.mockImplementationOnce(async () => {
			await gate;
			return { before: null, sources: [] };
		});
	else
		getFeed.mockImplementationOnce(async () => {
			await gate;
			return { posts: [], before: null };
		});
	// Keep the socket open on another page while the destination loads.
	const { workspace, queryClient, router } = renderWorkspace("member", {
		url: "/studio/settings/account",
	});
	await screen.findByRole("heading", { name: "Account" });
	const main = screen.getByRole("main");
	router.history.push(files ? "/studio/files" : "/studio");
	await waitFor(() =>
		expect(files ? listFiles : getFeed).toHaveBeenCalledOnce(),
	);
	const prefix = workspaceKeys(workspace.user.id, workspace.id)[
		files ? "files" : "feed"
	];
	const current = queryClient.getQueryCache().findAll({ queryKey: prefix })[0];
	expect(current?.state.fetchStatus).toBe("fetching");
	vi.mocked(openRoomSocket).mock.calls[0]?.[0].onEvent({
		type: "reset",
		seq: 1,
	});
	// Hold the stale response well past the reset.
	await act(async () => {
		await new Promise((resolve) => setTimeout(resolve, 250));
	});
	expect(screen.getByRole("main")).toBe(main);
	expect(screen.getByRole("heading", { name: "Account" })).toBeTruthy();
	expect(screen.getByRole("status", { name: "Loading page" })).toBeTruthy();
	await act(async () => {
		release();
		await current?.promise;
	});
	await screen.findByRole("heading", { name: files ? "Files" : "Feed" });
	expect(screen.getByRole("main")).toBe(main);
	expect(screen.queryByRole("status", { name: "Loading page" })).toBeNull();
	await waitFor(() =>
		expect(files ? listFiles : getFeed).toHaveBeenCalledTimes(2),
	);
});

test("the ontology opens a message with its connected knowledge and people to ask", async () => {
	vi.stubEnv("VITE_ENABLE_ONTOLOGY", "true");
	const id = testPostId(20);
	const answerId = testPostId(21);
	const node = (nodeId: string, text: string, name: string) => ({
		id: nodeId as never,
		kind: "post" as const,
		text,
		createdAt: new Date(),
		postId: nodeId as never,
		threadId: id,
		channel: general,
		attachment: null,
		author: { id: `${nodeId.slice(0, -1)}9` as never, memberId: name, name },
		mentions: [],
	});
	const question = node(id, "Which region should we use?", "Jo Lee");
	const answer = node(answerId, "Frankfurt, for latency", "Ana Ruiz");
	vi.mocked(api.ontology.node).mockResolvedValue({
		node: question,
		related: [{ node: answer, relation: "related", incoming: false }],
		people: [answer.author],
	});
	renderWorkspace("member", { url: `/studio/ontology/${id}` });
	expect(
		await screen.findByRole("link", {
			name: "related to: Ana Ruiz, Frankfurt, for latency",
		}),
	).toBeTruthy();
	const help = await screen.findByRole("region", {
		name: "People who can help",
	});
	expect(within(help).getByText("Ana Ruiz")).toBeTruthy();
	expect(screen.getAllByText("related to")).toHaveLength(2);
	expect(api.ontology.node).toHaveBeenCalledWith({
		organizationId: "studio",
		nodeId: id,
	});
});

function last<T>(items: T[]) {
	const item = items.at(-1);
	expect.assert(item);
	return item;
}

test("owners delete their workspace before their account, and members confirm with a password", async () => {
	renderWorkspace("owner", {
		url: "/studio/settings/account/security",
		ownedWorkspaces: [{ slug: "studio", name: "Studio" }],
	});
	expect(await screen.findByText(/before deleting your account/)).toBeTruthy();
	expect(
		screen.getByRole("link", { name: "Studio" }).getAttribute("href"),
	).toBe("/studio/settings/workspace");
	expect(screen.queryByRole("button", { name: "Delete account" })).toBeNull();
	cleanup();

	const { router } = renderWorkspace("member", {
		url: "/studio/settings/account/security",
	});
	const remove = vi.mocked(api.account.remove);
	remove.mockRejectedValueOnce(
		Object.assign(new Error("wrong"), { code: "PASSWORD_INCORRECT" }),
	);
	fireEvent.click(
		await screen.findByRole("button", { name: "Delete account" }),
	);
	const password = await screen.findByLabelText(
		"Enter your password to confirm",
	);
	const confirm = () =>
		fireEvent.click(
			last(screen.getAllByRole("button", { name: "Delete account" })),
		);
	fireEvent.change(password, { target: { value: "wrong" } });
	confirm();
	expect(await screen.findByText("That password is incorrect.")).toBeTruthy();
	remove.mockResolvedValueOnce();
	vi.mocked(api.session.get).mockResolvedValue(null);
	fireEvent.change(password, { target: { value: "right" } });
	confirm();
	await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
	expect(remove).toHaveBeenLastCalledWith({ password: "right" });
});

test("deleting a workspace requires typing its URL and leaves for onboarding", async () => {
	vi.mocked(api.members.access).mockResolvedValue({
		members: [],
		invitations: [],
		sharedCode: null,
	});
	const { router } = renderWorkspace("owner", {
		url: "/studio/settings/workspace",
	});
	fireEvent.click(
		await screen.findByRole("button", { name: "Delete workspace" }),
	);
	const submit = last(
		await screen.findAllByRole("button", { name: "Delete workspace" }),
	);
	expect(submit.hasAttribute("disabled")).toBe(true);
	fireEvent.change(screen.getByLabelText(/to confirm/), {
		target: { value: "studio" },
	});
	vi.mocked(api.workspaces.remove).mockImplementation(async () => {
		vi.mocked(api.workspaces.list).mockResolvedValue({
			items: [],
			defaultSlug: null,
		});
	});
	fireEvent.click(submit);
	await waitFor(() =>
		expect(router.state.location.pathname).toBe("/onboarding"),
	);
	expect(api.workspaces.remove).toHaveBeenCalledWith({
		organizationId: workspaceId.parse("studio"),
	});
});

test("DM changes patch the inbox without a refetch and a reconnect resumes from the last change", async () => {
	const people = [
		{
			memberId: "bea",
			name: "Bea",
			image: undefined,
			status: null,
			latest: null,
		},
	];
	getDirectInbox.mockResolvedValueOnce(people).mockResolvedValueOnce(people);
	const { workspace, queryClient } = renderWorkspace("member", {
		url: "/studio/dm",
	});
	const inbox = [
		...workspaceKeys(workspace.user.id, workspace.id).dms,
		"inbox",
	];
	await waitFor(() => expect(queryClient.getQueryData(inbox)).toBeTruthy());
	const calls = getDirectInbox.mock.calls.length;
	const room = vi.mocked(openRoomSocket).mock.calls[0]?.[0];
	expect.assert(room);
	act(() => {
		room.onOpen();
		room.onEvent({ type: "reset", seq: 4 });
	});
	await waitFor(() => expect(getDirectInbox).toHaveBeenCalledTimes(calls + 1));
	const frame = live({
		kind: "dm.created",
		peerId: "bea",
		message: {
			id: testMessageId(9),
			body: "Are you around?",
			createdAt: Date.now(),
			mine: false,
		},
	});
	act(() => room.onEvent(frame));
	expect(queryClient.getQueryData(inbox)).toMatchObject([
		{ memberId: "bea", latest: { preview: "Are you around?", mine: false } },
	]);
	expect(getDirectInbox).toHaveBeenCalledTimes(calls + 1);
	act(() => {
		room.onClose(1006);
		window.dispatchEvent(new Event("online"));
	});
	expect(openRoomSocket).toHaveBeenCalledTimes(2);
	const next = vi.mocked(openRoomSocket).mock.calls[1]?.[0];
	act(() => next?.onOpen());
	expect(socketSends(1)).toContainEqual([
		{ type: "hello", since: frame.seq, channelId: null },
	]);
	expect(getDirectInbox).toHaveBeenCalledTimes(calls + 1);
});
