// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ProfileMenu } from "#/components/profile-menu.tsx";
import { TooltipProvider } from "#/components/ui/tooltip.tsx";
import { authClient } from "#/lib/auth-client.ts";

vi.mock("#/lib/auth-client.ts", () => ({
	authClient: {
		updateUser: vi.fn(async () => ({ error: { message: "Offline" } })),
		signOut: vi.fn(async () => ({ error: { message: "Offline" } })),
	},
}));

afterEach(() => {
	cleanup();
	document.documentElement.classList.remove("dark");
	vi.clearAllMocks();
});

test("profile details and sign out stay inside the menu, with a retry after a failed sign out", async () => {
	const user = { id: "member", name: "Jo Lee", email: "jo@example.com" };
	render(
		<QueryClientProvider client={new QueryClient()}>
			<TooltipProvider>
				<ProfileMenu workspace={{ user, name: "Studio", role: "member" }} />
			</TooltipProvider>
		</QueryClientProvider>,
	);
	const trigger = screen.getByRole("button", { name: "Profile menu" });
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
	const user = { id: "member", name: "Jo Lee", email: "jo@example.com" };
	render(
		<QueryClientProvider client={new QueryClient()}>
			<TooltipProvider>
				<ProfileMenu workspace={{ user, name: "Studio", role: "admin" }} />
			</TooltipProvider>
		</QueryClientProvider>,
	);
	fireEvent.click(screen.getByRole("button", { name: "Profile menu" }));
	expect(await screen.findByText("Studio")).toBeTruthy();
	expect(screen.getByText("admin")).toBeTruthy();
	const theme = screen.getByRole("menuitemcheckbox", { name: "Dark mode" });
	fireEvent.click(theme);
	expect(document.documentElement.classList.contains("dark")).toBe(true);
	fireEvent.click(theme);
	expect(document.documentElement.classList.contains("dark")).toBe(false);
	fireEvent.click(screen.getByRole("menuitem", { name: "Account settings" }));
	const name = await screen.findByLabelText("Display name");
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
