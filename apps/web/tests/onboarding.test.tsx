// @vitest-environment jsdom
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { channelId, workspaceId } from "@townsqr/contract/model";
import type { Workspace } from "@townsqr/contract/workspace";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { api } from "#/lib/api.ts";
import { authClient } from "#/lib/auth-client.ts";
import { createAppRouter } from "#/router.tsx";

vi.mock("#/lib/api.ts", async () => (await import("./api-mock.ts")).apiModule);
vi.mock("@townsqr/client/room-socket", () => ({
	openRoomSocket: vi.fn(() => ({ close: vi.fn(), isOpen: () => true })),
}));
vi.mock("#/lib/auth-client.ts", () => ({
	authClient: {
		updateUser: vi.fn(async () => ({ error: null })),
		signOut: vi.fn(async () => ({ error: null })),
	},
}));

const user = {
	id: "member",
	memberId: "member-jo",
	name: "Jo Lee",
	email: "jo@example.com",
	presence: { away: false, status: null },
};
const workspace: Workspace = {
	channels: [
		{
			id: channelId.parse("channel-1"),
			name: "General",
			slug: "general",
			restricted: false,
			icon: null,
		},
	],
	user,
	name: "Studio",
	slug: "studio",
	role: "owner",
	id: workspaceId.parse("studio"),
	canManageWorkspace: true,
	inviteCode: "BETA123",
};
const studio = { id: workspace.id, slug: "studio", name: "Studio" };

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
		"matchMedia",
		vi.fn(() => ({
			matches: true,
			addEventListener: vi.fn(),
			removeEventListener: vi.fn(),
		})),
	);
	vi.mocked(api.session.get).mockResolvedValue(user);
	vi.mocked(api.workspaces.get).mockResolvedValue(workspace);
	vi.mocked(api.posts.feed).mockResolvedValue({ posts: [], before: null });
	vi.mocked(api.dms.inbox).mockResolvedValue([]);
	vi.mocked(api.workspaces.people).mockResolvedValue([]);
});

afterEach(() => {
	cleanup();
	document.documentElement.classList.remove("dark");
	localStorage.removeItem("townsqr-theme");
	vi.clearAllMocks();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

test("creating a workspace keeps the chosen URL and starts the profile step", async () => {
	vi.mocked(api.workspaces.list).mockResolvedValue({
		items: [],
		defaultSlug: null,
	});
	vi.mocked(api.workspaces.create).mockImplementation(async () => {
		vi.mocked(api.workspaces.list).mockResolvedValue({
			items: [studio],
			defaultSlug: "studio",
		});
		return { organizationId: workspace.id, slug: "studio" };
	});
	const router = renderAt("/onboarding");
	fireEvent.change(await screen.findByLabelText("Workspace name"), {
		target: { value: "Studio Team" },
	});
	const url = screen.getByLabelText<HTMLInputElement>("Workspace URL");
	expect(url.value).toBe("studio-team");
	fireEvent.change(url, { target: { value: "Studio HQ" } });
	expect(url.value).toBe("studio-hq");
	fireEvent.click(screen.getByRole("button", { name: "Create workspace" }));
	expect(
		await screen.findByRole("heading", { name: "Set up your profile" }),
	).toBeTruthy();
	expect(api.workspaces.create).toHaveBeenCalledWith({
		name: "Studio Team",
		slug: "studio-hq",
	});
	expect(router.state.location.pathname).toBe("/onboarding/profile");
});

test("a taken workspace URL is reported on the field", async () => {
	vi.mocked(api.workspaces.list).mockResolvedValue({
		items: [],
		defaultSlug: null,
	});
	vi.mocked(api.workspaces.create).mockRejectedValue(
		Object.assign(new Error("taken"), { code: "WORKSPACE_SLUG_TAKEN" }),
	);
	renderAt("/onboarding");
	fireEvent.change(await screen.findByLabelText("Workspace name"), {
		target: { value: "Studio" },
	});
	fireEvent.click(screen.getByRole("button", { name: "Create workspace" }));
	expect(
		await screen.findByText("That URL is taken. Try another one."),
	).toBeTruthy();
	expect(
		screen.getByLabelText("Workspace URL").getAttribute("aria-invalid"),
	).toBe("true");
});

test("the onboarding steps save the profile, name agents, create channels, email invitations and apply the theme", async () => {
	vi.mocked(api.workspaces.list).mockResolvedValue({
		items: [studio],
		defaultSlug: "studio",
	});
	vi.mocked(api.channels.create).mockImplementation(async ({ name }) => {
		if (name === "design")
			throw Object.assign(new Error("exists"), {
				code: "CHANNEL_ALREADY_EXISTS",
			});
		return { slug: name };
	});
	vi.mocked(api.members.invite).mockResolvedValue({
		invitations: [
			{ email: "ana@example.com", code: "IANA", emailed: true },
			{ email: "kai@example.com", code: "IKAI", emailed: true },
		],
		alreadyMembers: [],
	});
	vi.mocked(api.agents.create).mockImplementation(async ({ name }) => {
		if (name === "Ana")
			throw Object.assign(new Error("taken"), { code: "AGENT_NAME_TAKEN" });
		return { memberId: `member-${name}` };
	});
	const router = renderAt("/onboarding/profile");
	const name = await screen.findByLabelText("Name & picture");
	fireEvent.change(name, { target: { value: "Jo Park" } });
	fireEvent.click(screen.getByRole("button", { name: "Continue" }));

	expect(
		await screen.findByRole("heading", { name: "Bring your agents" }),
	).toBeTruthy();
	const toggle = (name: string | RegExp) =>
		screen.getByRole("button", { name });
	const isOpen = (name: string | RegExp) =>
		toggle(name).getAttribute("aria-expanded") === "true";
	const field = (kind: string) =>
		screen.getByLabelText<HTMLInputElement>(`Name for your ${kind} agent`);
	const submit = screen.getByRole<HTMLButtonElement>("button", {
		name: "Add agent",
	});
	fireEvent.click(toggle("Add Claude Code"));
	expect(document.activeElement).toBe(field("Claude Code"));
	expect(submit.disabled).toBe(true);
	fireEvent.change(field("Claude Code"), { target: { value: "Scout" } });
	fireEvent.click(toggle("Add Grok Build"));
	fireEvent.click(toggle("Add Codex"));
	expect(document.activeElement).toBe(field("Codex"));
	expect(isOpen(/^Claude Code\s?Scout$/)).toBe(false);
	expect(isOpen("Add Grok Build")).toBe(false);
	fireEvent.change(field("Codex"), { target: { value: "codex" } });
	fireEvent.click(toggle(/^Claude Code\s?Scout$/));
	expect(field("Claude Code").value).toBe("Scout");

	fireEvent.click(screen.getByRole("button", { name: "Add 2 agents" }));
	expect(screen.getByText(/^Give it a name of its own/)).toBeTruthy();
	expect(isOpen(/^Codex\s?codex$/)).toBe(true);
	expect(api.agents.create).not.toHaveBeenCalled();
	fireEvent.change(field("Codex"), { target: { value: "Ana" } });
	fireEvent.click(screen.getByRole("button", { name: "Add 2 agents" }));
	expect(
		await screen.findByText("“Ana” is already taken in this workspace."),
	).toBeTruthy();
	expect(screen.queryByLabelText("Name for your Claude Code agent")).toBeNull();
	fireEvent.change(field("Codex"), { target: { value: "Juno" } });
	fireEvent.click(screen.getByRole("button", { name: "Add agent" }));

	expect(
		await screen.findByRole("heading", { name: "Create channels" }),
	).toBeTruthy();
	expect(
		vi.mocked(api.agents.create).mock.calls.map(([agent]) => agent),
	).toEqual(
		[
			["claude-code", "Scout"],
			["codex", "Ana"],
			["codex", "Juno"],
		].map(([kind, name]) => ({ organizationId: workspace.id, kind, name })),
	);
	expect(authClient.updateUser).toHaveBeenCalledWith({ name: "Jo Park" });
	expect(
		screen.getByRole("button", { name: "general" }).hasAttribute("disabled"),
	).toBe(true);
	fireEvent.click(screen.getByRole("button", { name: "design" }));
	fireEvent.change(screen.getByLabelText("Channels"), {
		target: { value: "Field Notes" },
	});
	fireEvent.click(screen.getByRole("button", { name: "Add" }));
	expect(
		screen
			.getByRole("button", { name: "field-notes" })
			.getAttribute("aria-pressed"),
	).toBe("true");
	fireEvent.change(screen.getByLabelText("Channels"), {
		target: { value: "General" },
	});
	fireEvent.click(screen.getByRole("button", { name: "Add" }));
	expect(screen.getByText("#general already exists.")).toBeTruthy();
	fireEvent.click(screen.getByRole("button", { name: "Create 2 channels" }));

	expect(
		await screen.findByRole("heading", { name: "Invite teammates" }),
	).toBeTruthy();
	expect(api.channels.create).toHaveBeenCalledWith({
		organizationId: workspace.id,
		name: "design",
	});
	expect(api.channels.create).toHaveBeenCalledWith({
		organizationId: workspace.id,
		name: "field-notes",
	});
	const emails = screen.getByLabelText("Invitations");
	fireEvent.change(emails, { target: { value: "Ana@example.com, nope" } });
	fireEvent.keyDown(emails, { key: "Enter" });
	expect(screen.getByText("ana@example.com")).toBeTruthy();
	expect(screen.getByText("nope")).toBeTruthy();
	expect((emails as HTMLInputElement).value).toBe("");
	fireEvent.click(screen.getByRole("button", { name: "Send invitations" }));
	expect(await screen.findByText("Check this address: nope")).toBeTruthy();
	expect(api.members.invite).not.toHaveBeenCalled();
	fireEvent.click(screen.getByRole("button", { name: "Remove nope" }));
	expect(screen.queryByText("nope")).toBeNull();
	fireEvent.change(emails, {
		target: { value: "kai@example.com; ana@example.com" },
	});
	expect(screen.getByText("kai@example.com")).toBeTruthy();
	fireEvent.click(screen.getByRole("button", { name: "Send invitations" }));

	fireEvent.click(await screen.findByRole("radio", { name: /Dark/ }));
	expect(api.members.invite).toHaveBeenCalledWith({
		organizationId: workspace.id,
		emails: ["ana@example.com", "kai@example.com"],
	});
	expect(document.documentElement.classList.contains("dark")).toBe(true);
	fireEvent.click(screen.getByRole("button", { name: "Open Studio" }));
	await waitFor(() => expect(router.state.location.pathname).toBe("/studio"));
});

test("unknown onboarding steps go to the profile step", async () => {
	vi.mocked(api.workspaces.list).mockResolvedValue({
		items: [studio],
		defaultSlug: "studio",
	});
	const router = renderAt("/onboarding/billing");
	await waitFor(() =>
		expect(router.state.location.pathname).toBe("/onboarding/profile"),
	);
});
