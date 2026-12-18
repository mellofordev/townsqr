// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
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
import { AccountSettings } from "#/components/account-settings.tsx";
import { ProfileMenu } from "#/components/profile-menu.tsx";
import { TooltipProvider } from "#/components/ui/tooltip.tsx";
import { authClient } from "#/lib/auth-client.ts";

vi.mock("#/lib/workspace.ts", () => ({}));
vi.mock("#/lib/auth-client.ts", () => ({
	authClient: {
		updateUser: vi.fn(async () => ({ error: { message: "Offline" } })),
		revokeOtherSessions: vi.fn(async () => ({ error: null })),
		changePassword: vi.fn(async () => ({ error: null })),
		signOut: vi.fn(async () => ({ error: { message: "Offline" } })),
	},
}));

const user = { id: "member", name: "Jo Lee", email: "jo@example.com" };
function renderProfile(role: string, hasPassword = true) {
	vi.spyOn(window, "scrollTo").mockImplementation(() => {});
	const workspace = { user, name: "Studio", role };
	const root = createRootRoute();
	const index = createRoute({
		getParentRoute: () => root,
		path: "/",
		component: () => <ProfileMenu workspace={workspace} />,
	});
	const account = createRoute({
		getParentRoute: () => root,
		path: "/settings/account",
		component: () => (
			<AccountSettings
				workspace={workspace}
				account={{
					createdAt: new Date(),
					hasGoogle: !hasPassword,
					hasPassword,
				}}
			/>
		),
	});
	const router = createRouter({
		routeTree: root.addChildren([index, account]),
		history: createMemoryHistory({ initialEntries: ["/"] }),
	});
	render(
		<QueryClientProvider client={new QueryClient()}>
			<TooltipProvider>
				<RouterProvider router={router} />
			</TooltipProvider>
		</QueryClientProvider>,
	);
}

afterEach(() => {
	cleanup();
	document.documentElement.classList.remove("dark");
	vi.clearAllMocks();
	vi.restoreAllMocks();
});

test("profile details and sign out stay inside the menu, with a retry after a failed sign out", async () => {
	renderProfile("member");
	const trigger = await screen.findByRole("button", { name: "Profile menu" });
	expect(screen.queryByText(user.email)).toBeNull();
	expect(screen.queryByText("Sign out")).toBeNull();
	fireEvent.click(trigger);
	expect(await screen.findByText(user.email)).toBeTruthy();
	expect(within(screen.getByRole("menu")).getByText(user.name)).toBeTruthy();
	expect(authClient.signOut).not.toHaveBeenCalled();

	const logout = screen.getByRole("menuitem", { name: "Sign out" });
	fireEvent.click(logout);
	expect((await screen.findByRole("alert")).textContent).toContain("Try again");
	expect(authClient.signOut).toHaveBeenCalledTimes(1);
	expect(logout.getAttribute("aria-disabled")).not.toBe("true");

	fireEvent.keyDown(logout, { key: "Escape" });
	await waitFor(() => expect(screen.queryByText(user.email)).toBeNull());
});

test("profile settings show the workspace role and preserve a failed display name edit", async () => {
	renderProfile("admin");
	fireEvent.click(await screen.findByRole("button", { name: "Profile menu" }));
	expect(await screen.findByText("Studio")).toBeTruthy();
	expect(screen.getByText("admin")).toBeTruthy();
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
	const save = screen.getByRole("button", { name: "Save changes" });
	expect(save.hasAttribute("disabled")).toBe(true);
	fireEvent.change(name, { target: { value: "  " } });
	expect(save.hasAttribute("disabled")).toBe(true);
	fireEvent.change(name, { target: { value: "  Jo Ray  " } });
	fireEvent.click(save);
	expect((await screen.findByRole("alert")).textContent).toContain(
		"Could not save",
	);
	expect(authClient.updateUser).toHaveBeenCalledWith({ name: "Jo Ray" });
	expect(name).toHaveProperty("value", "  Jo Ray  ");
	expect(save.hasAttribute("disabled")).toBe(false);
});

test("account actions respect the sign-in method and can end other sessions", async () => {
	renderProfile("owner", false);
	fireEvent.click(await screen.findByRole("button", { name: "Profile menu" }));
	fireEvent.click(
		await screen.findByRole("menuitem", { name: "Account settings" }),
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
	renderProfile("member");
	fireEvent.click(await screen.findByRole("button", { name: "Profile menu" }));
	fireEvent.click(
		await screen.findByRole("menuitem", { name: "Account settings" }),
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
	expect(await screen.findByRole("alert")).toBeTruthy();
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
