// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { Route as Channels } from "#/routes/settings/channels.tsx";
import { Route as Members } from "#/routes/settings/members.tsx";
import {
	createOrganizationInvite,
	updateOrganizationChannel,
} from "#/lib/workspace.ts";

vi.mock("#/lib/route-guards.ts", () => ({
	requireWorkspaceSettingsRoute: vi.fn(),
}));
vi.mock("#/lib/workspace.ts", () => {
	const settings = {
		member: { userId: "owner", role: "owner" },
		organization: { id: "workspace" },
		members: [],
		invites: [],
		channels: [
			{ id: "one", name: "general" },
			{ id: "two", name: "design" },
		],
	};
	return {
		useWorkspaceSettings: () => ({ data: settings }),
		createOrganizationInvite: vi.fn(),
		updateOrganizationChannel: vi.fn(),
		workspaceSettingsQueryKey: ["settings"],
		workspaceSummaryQueryKey: ["summary"],
	};
});

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
	vi.unstubAllGlobals();
});

function renderPage(route: typeof Members | typeof Channels) {
	const Page = route.options.component;
	if (!Page) throw new Error("Missing settings page");
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
	render(
		<QueryClientProvider client={new QueryClient()}>
			<Page />
		</QueryClientProvider>,
	);
}

test("channel editing keeps the correct name and returns focus to the opener", async () => {
	renderPage(Channels);
	const edit = screen.getByRole("button", { name: "Edit design" });
	edit.focus();
	fireEvent.click(edit);
	const name = await screen.findByLabelText("Name");
	expect((name as HTMLInputElement).value).toBe("design");
	expect(screen.getByRole("combobox").textContent).toContain(
		"All workspace members",
	);
	fireEvent.change(name, { target: { value: "Design team" } });
	fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
	await waitFor(() =>
		expect(updateOrganizationChannel).toHaveBeenCalledWith({
			data: {
				organizationId: "workspace",
				channelId: "two",
				name: "Design team",
			},
		}),
	);
	await waitFor(() => expect(document.activeElement).toBe(edit));
	fireEvent.click(screen.getByRole("button", { name: "Create channel" }));
	expect(
		((await screen.findByLabelText("Name")) as HTMLInputElement).value,
	).toBe("");
});

test("nested channel menu keeps multiple selections and Escape dismisses only the menu", async () => {
	renderPage(Members);
	fireEvent.click(screen.getByRole("button", { name: "Invite member" }));
	fireEvent.change(await screen.findByLabelText("Email"), {
		target: { value: "new@example.test" },
	});
	fireEvent.click(screen.getByLabelText("Channel access"));
	const selected = await screen.findByRole("option", {
		name: "Selected channels only",
	});
	fireEvent.pointerDown(selected);
	fireEvent.click(selected);
	fireEvent.click(await screen.findByLabelText("Channels"));
	const choices = await screen.findAllByRole("menuitemcheckbox");
	fireEvent.click(choices[0]);
	fireEvent.click(choices[1]);
	expect(choices[0].getAttribute("aria-checked")).toBe("true");
	expect(choices[1].getAttribute("aria-checked")).toBe("true");
	fireEvent.keyDown(choices[1], { key: "Escape" });
	await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
	fireEvent.click(screen.getByRole("button", { name: "Send invitation" }));
	await waitFor(() =>
		expect(createOrganizationInvite).toHaveBeenCalledWith({
			data: {
				organizationId: "workspace",
				email: "new@example.test",
				role: "member",
				channelAccess: "selected-only",
				channelIds: ["one", "two"],
			},
		}),
	);
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});
