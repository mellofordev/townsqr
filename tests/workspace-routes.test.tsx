// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	createMemoryHistory,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { NameForm } from "#/components/settings/name-form.tsx";
import { Toaster } from "#/components/ui/sonner.tsx";
import { getAccountInfo, updateAvatar } from "#/functions/account.ts";
import { getCurrentSession } from "#/functions/auth-session.ts";
import { searchKnowledge } from "#/functions/knowledge.ts";
import { getWorkspaceSummary } from "#/functions/workspace.ts";
import { authClient } from "#/lib/auth-client.ts";
import { openRoomSocket } from "#/lib/room-socket.ts";
import { routeTree } from "#/routeTree.gen";
import { channelId, postId, workspaceId } from "#/types/model.ts";

vi.mock("#/functions/workspace.ts", () => ({
	getWorkspaceSummary: vi.fn(),
	switchWorkspace: vi.fn(),
}));
vi.mock("#/functions/auth-session.ts", () => ({ getCurrentSession: vi.fn() }));
vi.mock("#/functions/knowledge.ts", () => ({
	searchKnowledge: vi.fn(async () => ({ sources: [] })),
}));
vi.mock("#/functions/direct-messages.ts", () => ({
	getDirectInbox: vi.fn(async () => []),
}));
vi.mock("#/functions/feed.ts", () => ({
	getFeed: vi.fn(async () => ({ posts: [], before: null })),
}));
vi.mock("#/server/auth.ts", () => ({ auth: {} }));
vi.mock("#/server/env.ts", () => ({ getEnv: vi.fn() }));
vi.mock("#/lib/room-socket.ts", () => ({
	openRoomSocket: vi.fn(() => ({ close: vi.fn(), isOpen: () => true })),
}));
vi.mock("#/functions/account.ts", () => ({
	getAccountInfo: vi.fn(),
	updateAvatar: vi.fn(),
}));
vi.mock("#/lib/auth-client.ts", () => ({
	authClient: {
		updateUser: vi.fn(async () => ({ error: { message: "Offline" } })),
		revokeOtherSessions: vi.fn(async () => ({ error: null })),
		changePassword: vi.fn(async () => ({ error: null })),
		signOut: vi.fn(async () => ({ error: { message: "Offline" } })),
	},
}));

// Testing Library mounts inside the document. Keep the real root providers and outlet.
Object.assign(routeTree.options, { shellComponent: undefined });

const user = { id: "member", name: "Jo Lee", email: "jo@example.com" };
const general = {
	id: channelId.parse("channel-1"),
	name: "General",
	slug: "general",
	restricted: false,
};
function renderWorkspace(
	role: string,
	{ hasPassword = true, url = "/files" } = {},
) {
	vi.spyOn(window, "scrollTo").mockImplementation(() => {});
	const workspace = {
		channels: [general],
		user,
		name: "Studio",
		role,
		id: workspaceId.parse("studio"),
		choices: [
			{ id: workspaceId.parse("studio"), name: "Studio" },
			{ id: workspaceId.parse("alt"), name: "Other" },
		],
		canManageWorkspace: role !== "member",
		inviteCode: role === "member" ? null : "BETA123",
	};
	vi.mocked(getWorkspaceSummary).mockResolvedValue(workspace);
	vi.mocked(getCurrentSession).mockResolvedValue(user);
	vi.mocked(getAccountInfo).mockResolvedValue({
		createdAt: new Date(),
		hasGoogle: !hasPassword,
		hasPassword,
	});
	const queryClient = new QueryClient();
	const router = createRouter({
		routeTree,
		context: { queryClient },
		history: createMemoryHistory({ initialEntries: [url] }),
	});
	render(
		<QueryClientProvider client={queryClient}>
			<RouterProvider router={router} />
		</QueryClientProvider>,
	);
	return { workspace, queryClient, router };
}

afterEach(() => {
	cleanup();
	document.documentElement.classList.remove("dark");
	localStorage.removeItem("townsqr-theme");
	vi.clearAllMocks();
	vi.restoreAllMocks();
});

test.each([
	"/",
	"/files",
	"/chat/dm",
	"/ontology",
	"/settings/account",
])("refreshes the active workspace on %s when the room changes", async (url) => {
	const { workspace } = renderWorkspace("member", { url });
	await screen.findByRole("button", { name: "Studio workspace and account" });
	vi.mocked(getWorkspaceSummary).mockResolvedValue({
		...workspace,
		name: "Updated",
	});
	const room = vi.mocked(openRoomSocket).mock.calls[0]?.[0];
	room?.onEvent({ type: "workspace.changed" });
	expect(
		await screen.findByRole("button", {
			name: "Updated workspace and account",
		}),
	).toBeTruthy();
	expect(openRoomSocket).toHaveBeenCalledTimes(1);
});

test("a live channel rename preserves the open thread and comment anchor", async () => {
	const { workspace, router } = renderWorkspace("member", {
		url: "/channels/general?post=12#comment-14",
	});
	await screen.findByText("#General", { selector: "span" });
	const room = vi.mocked(openRoomSocket).mock.calls[0]?.[0];
	expect(room?.channelId).toBe(general.id);
	vi.mocked(getWorkspaceSummary).mockResolvedValue({
		...workspace,
		channels: [{ ...general, name: "News", slug: "news" }],
	});
	room?.onEvent({ type: "workspace.changed" });
	await waitFor(() =>
		expect(router.state.location.href).toBe(
			"/channels/news?post=12#comment-14",
		),
	);
	expect(await screen.findByText("#News", { selector: "span" })).toBeTruthy();
	expect(openRoomSocket).toHaveBeenCalledTimes(1);
});

test("channel access loss takes the reader back to the workspace feed", async () => {
	const { workspace, router } = renderWorkspace("member", {
		url: "/channels/general",
	});
	await screen.findByRole("heading", { name: "General" });
	vi.mocked(getWorkspaceSummary).mockResolvedValue({
		...workspace,
		channels: [],
	});
	vi.mocked(openRoomSocket).mock.calls[0]?.[0].onEvent({
		type: "workspace.changed",
	});
	await screen.findByRole("heading", { name: "Feed" });
	expect(router.state.location.pathname).toBe("/");
	expect(
		vi.mocked(openRoomSocket).mock.calls.at(-1)?.[0].channelId,
	).toBeUndefined();
});

test("Files hides a revoked channel even if its previous page is still cached", async () => {
	const id = postId.parse(15);
	const response = {
		organizationId: workspaceId.parse("studio"),
		before: undefined,
		sources: [
			{
				id,
				threadId: id,
				replyTo: null,
				body: "Plan",
				href: "/channels/general?post=15",
				authoredBy: { name: user.name, memberId: user.id },
				createdAt: new Date(),
				attachments: [
					{ id: "document", name: "plan.pdf", preview: null, size: 24 },
				],
				inChannel: general,
				mentions: [],
				taggedPeople: [],
			},
		],
	};
	vi.mocked(searchKnowledge)
		.mockResolvedValueOnce(response)
		.mockResolvedValueOnce(response);
	const { workspace } = renderWorkspace("member");
	await screen.findByTitle("plan.pdf");
	vi.mocked(getWorkspaceSummary).mockResolvedValue({
		...workspace,
		channels: [],
	});
	vi.mocked(openRoomSocket).mock.calls[0]?.[0].onEvent({
		type: "workspace.changed",
	});
	await screen.findByText("No files yet");
	expect(screen.queryByTitle("plan.pdf")).toBeNull();
	expect(searchKnowledge).toHaveBeenCalledTimes(2);
});

test("sidebar state survives page navigation without another workspace read or socket", async () => {
	renderWorkspace("member", { url: "/" });
	fireEvent.click(await screen.findByRole("button", { name: "Hide sidebar" }));
	fireEvent.click(screen.getByRole("link", { name: "Ontology" }));
	await screen.findByRole("heading", { name: "Ontology" });
	expect(
		screen
			.getByRole("button", { name: "Show sidebar" })
			.getAttribute("aria-expanded"),
	).toBe("false");
	expect(getWorkspaceSummary).toHaveBeenCalledOnce();
	expect(openRoomSocket).toHaveBeenCalledOnce();
});

test("account tabs share a query and the theme switch follows changes from other tabs", async () => {
	renderWorkspace("member", { url: "/settings/account" });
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

test("profile details and sign out stay inside the menu, with a retry after a failed sign out", async () => {
	renderWorkspace("member");
	const trigger = await screen.findByRole("button", {
		name: "Studio workspace and account",
	});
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
		await screen.findByRole("button", { name: "Studio workspace and account" }),
	);
	const menu = within(await screen.findByRole("menu"));
	expect(menu.queryByText("Studio")).toBeNull();
	expect(menu.queryByText("admin")).toBeNull();
	expect(
		menu
			.getByRole("menuitem", { name: "Workspace settings" })
			.getAttribute("href"),
	).toBe("/settings/workspace");
	expect(menu.getByRole("menuitem", { name: "Invite people" })).toBeTruthy();
	const theme = screen.getByRole("menuitemcheckbox", { name: "Dark mode" });
	fireEvent.click(theme);
	expect(document.documentElement.classList.contains("dark")).toBe(true);
	fireEvent.click(theme);
	expect(document.documentElement.classList.contains("dark")).toBe(false);
	const settings = screen.getByRole("menuitem", { name: "Account settings" });
	expect(settings.getAttribute("href")).toBe("/settings/account");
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
	fireEvent.click(
		await screen.findByRole("button", { name: "Studio workspace and account" }),
	);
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
	fireEvent.click(
		await screen.findByRole("button", { name: "Studio workspace and account" }),
	);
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
		await screen.findByRole("button", { name: "Studio workspace and account" }),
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

test("profile has a photo picker, rejects non-images and links to security", async () => {
	renderWorkspace("member");
	fireEvent.click(
		await screen.findByRole("button", { name: "Studio workspace and account" }),
	);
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
