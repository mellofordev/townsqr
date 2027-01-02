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
		$fetch: vi.fn(async () => ({ data: null, error: { message: "Expired" } })),
		signIn: { social: vi.fn(async () => ({ error: null })) },
		requestPasswordReset: vi.fn(async () => ({ error: null })),
		resetPassword: vi.fn(async () => ({ error: null })),
		signOut: vi.fn(async () => ({ error: null })),
		updateUser: vi.fn(async () => ({ error: null })),
	},
}));

const user = {
	id: "bob",
	memberId: "member-bob",
	name: "Bob",
	email: "bob@example.com",
	presence: { away: false, status: null },
};
const studio: Workspace = {
	channels: [
		{
			id: channelId.parse("channel-1"),
			name: "general",
			slug: "general",
			restricted: false,
			icon: null,
		},
	],
	user,
	name: "Studio",
	slug: "studio",
	role: "member",
	id: workspaceId.parse("studio"),
	canManageWorkspace: false,
	inviteCode: null,
};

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
	vi.mocked(api.session.providers).mockResolvedValue({ google: false });
	vi.mocked(api.workspaces.previewInvite).mockResolvedValue({
		workspace: "Studio",
		slug: "studio",
		inviter: "Ana",
		email: "bob@example.com",
	});
});

afterEach(() => {
	cleanup();
	sessionStorage.clear();
	vi.clearAllMocks();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

test("forgot password sends a reset link without revealing whether the account exists", async () => {
	vi.mocked(api.session.get).mockResolvedValue(null);
	renderAt("/login");
	fireEvent.click(
		await screen.findByRole("link", { name: "Forgot password?" }),
	);
	await screen.findByRole("heading", { name: "Reset your password" });
	fireEvent.change(await screen.findByLabelText("Email"), {
		target: { value: "bob@example.com" },
	});
	fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));
	expect(
		await screen.findByRole("heading", { name: "Check your email" }),
	).toBeTruthy();
	expect(
		screen.getByText(/If an account exists for bob@example.com/),
	).toBeTruthy();
	expect(authClient.requestPasswordReset).toHaveBeenCalledWith({
		email: "bob@example.com",
		redirectTo: "/reset-password",
	});
});

test("a reset link sets a new password, and an invalid one offers a new link", async () => {
	vi.mocked(api.session.get).mockResolvedValue(null);
	const router = renderAt("/reset-password?token=abc");
	fireEvent.change(await screen.findByLabelText("New password"), {
		target: { value: "brand-new-passphrase" },
	});
	fireEvent.change(screen.getByLabelText("Confirm new password"), {
		target: { value: "something-else" },
	});
	fireEvent.click(screen.getByRole("button", { name: "Update password" }));
	expect(await screen.findByText("The passwords don’t match.")).toBeTruthy();
	fireEvent.change(screen.getByLabelText("Confirm new password"), {
		target: { value: "brand-new-passphrase" },
	});
	fireEvent.click(screen.getByRole("button", { name: "Update password" }));
	await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
	expect(authClient.resetPassword).toHaveBeenCalledWith({
		newPassword: "brand-new-passphrase",
		token: "abc",
	});
	cleanup();

	renderAt("/reset-password?error=INVALID_TOKEN");
	expect(
		await screen.findByRole("heading", { name: "This link has expired" }),
	).toBeTruthy();
	expect(
		screen
			.getByRole("link", { name: "Request a new link" })
			.getAttribute("href"),
	).toBe("/forgot-password");
});

test("an invite link names the workspace and prefills the invited email on sign-up", async () => {
	vi.mocked(api.session.get).mockResolvedValue(null);
	const router = renderAt("/join/IBOBINVITE");
	await waitFor(() => expect(router.state.location.pathname).toBe("/signup"));
	expect(
		await screen.findByRole("heading", { name: "Sign up with email" }),
	).toBeTruthy();
	expect(screen.getByText("Ana invited you to join Studio.")).toBeTruthy();
	expect(screen.getByLabelText<HTMLInputElement>("Email").value).toBe(
		"bob@example.com",
	);
});

test("joining a first workspace from an invite continues to member onboarding", async () => {
	vi.mocked(api.session.get).mockResolvedValue(user);
	vi.mocked(api.workspaces.list).mockResolvedValue({
		items: [],
		defaultSlug: null,
	});
	vi.mocked(api.workspaces.get).mockResolvedValue(studio);
	vi.mocked(api.workspaces.join).mockImplementation(async () => {
		vi.mocked(api.workspaces.list).mockResolvedValue({
			items: [{ id: studio.id, slug: "studio", name: "Studio" }],
			defaultSlug: "studio",
		});
		return { organizationId: studio.id, slug: "studio" };
	});
	const router = renderAt("/join/IBOBINVITE");
	expect(
		await screen.findByRole("heading", { name: "Join Studio" }),
	).toBeTruthy();
	expect(
		screen.getByText("Ana invited you to collaborate in Studio"),
	).toBeTruthy();
	fireEvent.click(screen.getByRole("button", { name: "Join Studio" }));
	expect(
		await screen.findByRole("heading", { name: "Set up your profile" }),
	).toBeTruthy();
	expect(api.workspaces.join).toHaveBeenCalledWith({
		inviteCode: "IBOBINVITE",
	});
	expect(
		screen.getAllByRole("button", { name: /^Step \d of 3$/ }),
	).toHaveLength(3);
	fireEvent.click(screen.getByRole("button", { name: "Continue" }));
	await screen.findByRole("heading", { name: "Bring your agents" });
	fireEvent.click(screen.getByRole("button", { name: "Skip" }));
	expect(
		await screen.findByRole("heading", { name: "Choose your style" }),
	).toBeTruthy();
	expect(router.state.location.pathname).toBe("/onboarding/appearance");
});

test("a personal invite for another address asks to switch accounts", async () => {
	vi.mocked(api.session.get).mockResolvedValue({
		...user,
		email: "someone@example.com",
	});
	vi.mocked(api.workspaces.list).mockResolvedValue({
		items: [],
		defaultSlug: null,
	});
	renderAt("/join/IBOBINVITE");
	expect(
		await screen.findByText(/This invitation is for bob@example.com/),
	).toBeTruthy();
	expect(screen.queryByRole("button", { name: "Join Studio" })).toBeNull();
	expect(
		screen.getByRole("button", { name: "Use a different account" }),
	).toBeTruthy();
});

test("an invite to a workspace you already belong to opens that workspace", async () => {
	vi.mocked(api.session.get).mockResolvedValue(user);
	vi.mocked(api.workspaces.list).mockResolvedValue({
		items: [{ id: studio.id, slug: "studio", name: "Studio" }],
		defaultSlug: "studio",
	});
	vi.mocked(api.workspaces.get).mockResolvedValue(studio);
	const router = renderAt("/join/IBOBINVITE");
	await waitFor(() => expect(router.state.location.pathname).toBe("/studio"));
	expect(screen.queryByRole("button", { name: "Join Studio" })).toBeNull();
	expect(api.workspaces.join).not.toHaveBeenCalled();
});

const desktopChallenge = "c".repeat(43);
const desktopPage = `/login/desktop?port=49152&challenge=${desktopChallenge}`;

test("the desktop app's sign-in page sends a signed-out browser to Google", async () => {
	vi.mocked(api.session.get).mockResolvedValue(null);
	renderAt(desktopPage);
	await waitFor(() =>
		expect(authClient.signIn.social).toHaveBeenCalledWith({
			provider: "google",
			callbackURL: desktopPage,
			errorCallbackURL: desktopPage,
		}),
	);
	expect(authClient.$fetch).not.toHaveBeenCalled();
});

test("a signed-in browser asks before signing the desktop app in", async () => {
	vi.mocked(api.session.get).mockResolvedValue(user);
	renderAt(desktopPage);
	const button = await screen.findByRole("button", { name: "Continue as Bob" });
	expect(authClient.$fetch).not.toHaveBeenCalled();
	expect(authClient.signIn.social).not.toHaveBeenCalled();
	fireEvent.click(button);
	await screen.findByText("Couldn’t sign you in");
	expect(authClient.$fetch).toHaveBeenCalledWith("/desktop/code", {
		method: "POST",
		body: { challenge: desktopChallenge },
	});
});

test("cancelling Google offers another try instead of looping", async () => {
	vi.mocked(api.session.get).mockResolvedValue(null);
	renderAt(`${desktopPage}&error=access_denied`);
	await screen.findByRole("button", { name: "Try Google again" });
	expect(authClient.signIn.social).not.toHaveBeenCalled();
});
