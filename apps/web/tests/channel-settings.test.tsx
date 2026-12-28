// @vitest-environment jsdom
import {
	QueryClient,
	QueryClientProvider,
	useQuery,
} from "@tanstack/react-query";
import {
	createMemoryHistory,
	createRootRoute,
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
import { channelAccessOptions } from "@townsqr/client/access";
import { userKeys, workspaceKeys } from "@townsqr/client/query-keys";
import { channelId, workspaceId } from "@townsqr/contract/model";
import type { Workspace } from "@townsqr/contract/workspace";
import { Toaster } from "sonner";
import { afterEach, expect, test, vi } from "vitest";
import { DeleteAction } from "#/components/delete-menu.tsx";
import { ChannelIconMenu } from "#/features/channels/channel-icon-menu.tsx";
import { ChannelMenu } from "#/features/feed/channel-menu.tsx";
import { Feed } from "#/features/feed/feed.tsx";
import { ChannelAccess } from "#/features/settings/channel-access.tsx";
import { WorkspaceChannelAccess } from "#/features/settings/workspace-channel-access.tsx";
import "#/features/emoji/picker-tabs.tsx";
import { api } from "#/lib/api.ts";
import { WorkspaceContext } from "#/store/workspace.ts";
import { testPostId } from "./ids.ts";

vi.mock("#/lib/api.ts", async () => (await import("./api-mock.ts")).apiModule);
vi.mock("@townsqr/client/feed", async (original) => ({
	...(await original<typeof import("@townsqr/client/feed")>()),
	feedOptions: (_api: unknown, { postId }: { postId?: string }) => ({
		queryKey: ["cached-feed", postId],
		initialData: {
			pages: [
				{
					posts: [
						{
							id: "0190a000-0000-7000-8000-000000000001",
							channelId: "removed",
							parentId: null,
							body: "Restricted content",
						},
					],
				},
			],
			pageParams: [null],
		},
		queryFn: vi.fn(),
		getNextPageParam: () => undefined,
		staleTime: Infinity,
	}),
}));
const getChannelAccess = vi.mocked(api.channels.access);
const setChannelMemberAccess = vi.mocked(api.channels.setMemberAccess);
const updateChannelAccess = vi.mocked(api.channels.updateAccess);
const deleteChannel = vi.mocked(api.channels.remove);

const channel = {
	id: channelId.parse("c1"),
	name: "Design",
	slug: "design",
	restricted: false,
	icon: null,
};
const workspace: Workspace = {
	id: workspaceId.parse("w1"),
	slug: "studio",
	name: "Studio",
	role: "admin" as const,
	canManageWorkspace: true,
	inviteCode: null,
	user: {
		id: "a",
		memberId: "member-a",
		name: "Alex",
		email: "a@example.com",
		presence: { away: false, status: null },
	},
	channels: [channel],
};

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
	vi.restoreAllMocks();
});

test("the channel dropdown links to management pages without exposing deletion", async () => {
	vi.spyOn(window, "scrollTo").mockImplementation(() => {});
	const router = createRouter({
		routeTree: createRootRoute({
			component: () => (
				<WorkspaceContext value={workspace}>
					<ChannelMenu channel={channel} />
				</WorkspaceContext>
			),
		}),
		history: createMemoryHistory({ initialEntries: ["/"] }),
	});
	render(<RouterProvider router={router} />);
	fireEvent.click(
		await screen.findByRole("button", { name: "Channel actions" }),
	);
	const menu = within(await screen.findByRole("menu"));
	expect(menu.queryByText(/Delete/)).toBeNull();
	expect(
		menu.getByRole("menuitem", { name: "Manage channel" }).getAttribute("href"),
	).toBe("/studio/settings/channels/design");
	expect(
		menu.getByRole("menuitem", { name: "Manage access" }).getAttribute("href"),
	).toBe("/studio/settings/channels/design/access");
});

test("the settings icon picker saves a coloured icon and can remove it", async () => {
	const setIcon = vi.mocked(api.channels.setIcon);
	const view = (icon: Workspace["channels"][number]["icon"]) => (
		<QueryClientProvider client={new QueryClient()}>
			<WorkspaceContext value={workspace}>
				<ChannelIconMenu channel={{ ...channel, icon }} framed />
			</WorkspaceContext>
		</QueryClientProvider>
	);
	const { rerender } = render(view(null));
	fireEvent.click(screen.getByRole("button", { name: "Change channel icon" }));
	fireEvent.click(await screen.findByRole("tab", { name: "Icons" }));
	fireEvent.click(screen.getByRole("radio", { name: "Blue" }));
	fireEvent.click(screen.getByRole("gridcell", { name: "megaphone" }));
	await waitFor(() =>
		expect(setIcon).toHaveBeenCalledWith({
			organizationId: workspace.id,
			channelId: channel.id,
			icon: { kind: "icon", name: "megaphone", color: "blue" },
		}),
	);
	rerender(view({ kind: "icon", name: "megaphone", color: "blue" }));
	fireEvent.click(screen.getByRole("button", { name: "Change channel icon" }));
	fireEvent.click(await screen.findByRole("button", { name: "Remove" }));
	await waitFor(() =>
		expect(setIcon).toHaveBeenLastCalledWith({
			organizationId: workspace.id,
			channelId: channel.id,
			icon: null,
		}),
	);
});

test("the danger zone asks for confirmation and cancel preserves the channel", async () => {
	render(
		<QueryClientProvider client={new QueryClient()}>
			<DeleteAction
				workspace={workspace}
				target={{ kind: "channel", channel }}
			/>
		</QueryClientProvider>,
	);
	const trigger = screen.getByRole("button", { name: "Delete channel" });
	fireEvent.click(trigger);
	const dialog = await screen.findByRole("dialog", { name: "Delete #Design?" });
	fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(deleteChannel).not.toHaveBeenCalled();
	fireEvent.click(trigger);
	fireEvent.click(
		within(await screen.findByRole("dialog")).getByRole("button", {
			name: "Delete channel",
		}),
	);
	await waitFor(() =>
		expect(deleteChannel).toHaveBeenCalledWith({
			organizationId: workspace.id,
			channelId: channel.id,
		}),
	);
});

test("the feed and post detail hide cached content when a channel is no longer accessible", async () => {
	vi.spyOn(window, "scrollTo").mockImplementation(() => {});
	const router = createRouter({
		routeTree: createRootRoute({
			component: () => (
				<Feed
					workspace={workspace}
					channel={null}
					postId={testPostId(1)}
					viewport={{ current: null }}
					display={{ groupByDay: false }}
					onNewPost={vi.fn()}
				/>
			),
		}),
		history: createMemoryHistory({ initialEntries: ["/"] }),
	});
	render(
		<QueryClientProvider client={new QueryClient()}>
			<RouterProvider router={router} />
		</QueryClientProvider>,
	);
	expect(
		await screen.findByText("This post is no longer available."),
	).toBeTruthy();
	expect(screen.getByText("Your feed")).toBeTruthy();
	expect(screen.queryByText("Restricted content")).toBeNull();
});

test("restricted access preserves admins, supports selecting members and keeps edits on failure", async () => {
	const access = {
		restricted: false,
		members: [
			{
				id: "a",
				name: "Alex",
				email: "a@example.com",
				role: "admin" as const,
				automatic: true,
				selected: false,
			},
			{
				id: "b",
				name: "Bea",
				email: "b@example.com",
				role: "member" as const,
				automatic: false,
				selected: false,
			},
		],
	};
	getChannelAccess.mockResolvedValueOnce(access);
	updateChannelAccess.mockRejectedValueOnce(new Error("Offline"));
	render(
		<QueryClientProvider client={new QueryClient()}>
			<ChannelAccess workspace={workspace} channel={channel} />
			<Toaster theme="light" />
		</QueryClientProvider>,
	);
	const save = await screen.findByRole("button", { name: "Save changes" });
	expect(save).toHaveProperty("disabled", true);
	fireEvent.click(screen.getByRole("radio", { name: /Restricted/ }));
	const admin = screen.getByRole("checkbox", { name: /Alex/ });
	expect(admin).toHaveProperty("checked", true);
	expect(admin).toHaveProperty("disabled", true);
	const member = screen.getByRole("checkbox", { name: /Bea/ });
	fireEvent.click(member);
	fireEvent.click(save);
	expect(
		(await screen.findByText("Could not save access. Try again.")).closest(
			'[data-type="error"]',
		),
	).toBeTruthy();
	expect(updateChannelAccess.mock.calls[0]?.[0]).toEqual({
		organizationId: workspace.id,
		channelId: channel.id,
		wasRestricted: false,
		grant: ["b"],
		revoke: [],
	});
	expect(member).toHaveProperty("checked", true);
	fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
	expect(screen.getByRole("radio", { name: /Everyone/ })).toHaveProperty(
		"checked",
		true,
	);
	expect(save).toHaveProperty("disabled", true);
});

function renderCard(restricted = false) {
	const client = new QueryClient();
	let current = {
		...workspace,
		channels: [
			{ ...channel, restricted },
			...Array.from({ length: 5 }, (_, index) => ({
				...channel,
				name: `Room ${index}`,
				id: channelId.parse(`room${index}`),
			})),
		],
	};
	const members = ["Alex", "Bea", "Jay"].map((name, i) => ({
		id: name,
		name,
		email: `${name}@example.com`,
		role: i ? ("member" as const) : ("admin" as const),
		automatic: i === 0,
		channelIds: [] as string[],
	}));
	updateChannelAccess.mockImplementation(async (data) => {
		current = {
			...current,
			channels: current.channels.map((c) =>
				c.id === data.channelId
					? { ...c, restricted: "restricted" in data && data.restricted }
					: c,
			),
		};
	});
	setChannelMemberAccess.mockResolvedValue(undefined);
	function Card() {
		const ws = useQuery({
			queryKey: userKeys(workspace.user.id).workspace,
			initialData: current,
			queryFn: async () => current,
			staleTime: Infinity,
		});
		const access = useQuery({
			queryKey: workspaceKeys(workspace.user.id, workspace.id).workspaceAccess,
			initialData: { members },
			queryFn: async () => ({ members }),
			staleTime: Infinity,
		});
		return (
			<WorkspaceChannelAccess
				workspace={ws.data}
				members={access.data.members}
			/>
		);
	}
	render(
		<QueryClientProvider client={client}>
			<Card />
			<Toaster theme="light" />
		</QueryClientProvider>,
	);
	return within(screen.getByRole("region", { name: "Channel access" }));
}

test("the visibility menu saves immediately and exposes member controls inside the card", async () => {
	const card = renderCard();
	const search = card.getByRole("searchbox", { name: "Search channels" });
	fireEvent.change(search, { target: { value: "#Design" } });
	const trigger = card.getByRole("button", {
		name: /Manage access for #Design/,
	});
	fireEvent.click(trigger);
	const menu = within(
		await screen.findByRole("menu", { name: "Access to #Design" }),
	);
	expect(screen.queryByRole("dialog")).toBeNull();
	expect(menu.getAllByRole("menuitemradio")).toHaveLength(2);
	expect(menu.queryByRole("menuitemcheckbox")).toBeNull();
	expect(screen.queryByText("Save changes")).toBeNull();
	const everyone = menu.getByRole("menuitemradio", { name: /Everyone/ });
	expect(everyone.getAttribute("aria-checked")).toBe("true");
	fireEvent.keyDown(everyone, { key: "Escape", code: "Escape" });
	await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
	expect(updateChannelAccess).not.toHaveBeenCalled();
	fireEvent.click(trigger);
	fireEvent.click(
		await screen.findByRole("menuitemradio", { name: /Restricted/ }),
	);
	await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
	expect(updateChannelAccess).toHaveBeenCalledWith({
		organizationId: workspace.id,
		channelId: channel.id,
		restricted: true,
	});
	expect(
		await card.findByRole("combobox", { name: /Add members to #Design/ }),
	).toBeTruthy();
	expect(search).toHaveProperty("value", "#Design");
	await waitFor(() =>
		expect(trigger.getAttribute("aria-disabled")).not.toBe("true"),
	);
	fireEvent.click(trigger);
	const open = await screen.findByRole("menuitemradio", { name: /Everyone/ });
	expect(within(open).getByText(/past posts/)).toBeTruthy();
	fireEvent.click(open);
	await waitFor(() => expect(card.queryByText("Add members")).toBeNull());
	expect(updateChannelAccess).toHaveBeenLastCalledWith({
		organizationId: workspace.id,
		channelId: channel.id,
		restricted: false,
	});
});

test("admins are listed with their role and cannot be removed from a restricted channel", async () => {
	const card = renderCard(true);
	const list = within(card.getByRole("list", { name: "Members of #Design" }));
	expect(list.getByText("Alex")).toBeTruthy();
	expect(list.getByText("admin")).toBeTruthy();
	expect(list.queryByRole("button")).toBeNull();
	fireEvent.click(card.getByRole("combobox", { name: /Add members/ }));
	const admin = await screen.findByRole("option", { name: /Alex.*admin/ });
	expect(admin.getAttribute("aria-selected")).toBe("true");
	expect(admin.getAttribute("aria-disabled")).toBe("true");
	fireEvent.click(admin);
	expect(screen.queryByRole("dialog", { name: /Remove Alex/ })).toBeNull();
	expect(admin.getAttribute("aria-selected")).toBe("true");
	expect(setChannelMemberAccess).not.toHaveBeenCalled();
});

test("adding two members in quick succession saves both and lists each before Add members", async () => {
	const card = renderCard(true);
	let finishFirst = () => {};
	setChannelMemberAccess.mockImplementationOnce(
		() =>
			new Promise<void>((resolve) => {
				finishFirst = resolve;
			}),
	);
	fireEvent.click(
		card.getByRole("combobox", { name: "Add members to #Design" }),
	);
	const bea = await screen.findByRole("option", { name: /Bea/ });
	const jay = await screen.findByRole("option", { name: /Jay/ });
	fireEvent.click(bea);
	fireEvent.click(jay);
	await waitFor(() => expect(setChannelMemberAccess).toHaveBeenCalledTimes(2));
	expect(bea.getAttribute("aria-selected")).toBe("true");
	expect(jay.getAttribute("aria-selected")).toBe("true");
	finishFirst();
	await waitFor(() =>
		expect(bea.getAttribute("aria-disabled")).not.toBe("true"),
	);
	fireEvent.keyDown(screen.getByLabelText("Find members"), {
		key: "Escape",
		code: "Escape",
	});
	const list = await card.findByRole("list", { name: "Members of #Design" });
	await within(list).findByRole("button", { name: /Remove Bea/ });
	expect(within(list).getAllByRole("listitem")).toHaveLength(3);
	expect(
		within(list)
			.getAllByRole("button")
			.map((button) => button.getAttribute("aria-label")),
	).toEqual([
		"Remove Bea (Bea@example.com) from #Design",
		"Remove Jay (Jay@example.com) from #Design",
	]);
	const add = card.getByRole("combobox", { name: "Add members to #Design" });
	expect(
		list.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING,
	).toBeTruthy();
	const remove = card.getByRole("button", { name: /Remove Bea/ });
	expect(remove.getAttribute("data-variant")).toBe("secondary");
	fireEvent.click(remove);
	const confirm = await screen.findByRole("dialog", {
		name: "Remove Bea from #Design?",
	});
	expect(setChannelMemberAccess).toHaveBeenCalledTimes(2);
	fireEvent.click(within(confirm).getByRole("button", { name: "Cancel" }));
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(setChannelMemberAccess).toHaveBeenCalledTimes(2);
	fireEvent.click(remove);
	fireEvent.click(
		await screen.findByRole("button", { name: "Remove from channel" }),
	);
	await waitFor(() =>
		expect(card.queryByRole("button", { name: /Remove Bea/ })).toBeNull(),
	);
	expect(card.getByRole("button", { name: /Remove Jay/ })).toBeTruthy();
	const target = { organizationId: workspace.id, channelId: channel.id };
	expect(setChannelMemberAccess.mock.calls.map(([args]) => args)).toEqual([
		{ ...target, memberId: "Bea", granted: true },
		{ ...target, memberId: "Jay", granted: true },
		{ ...target, memberId: "Bea", granted: false },
	]);
	expect(updateChannelAccess).not.toHaveBeenCalled();
});

test("unchecking a member in the dropdown also requires confirmation", async () => {
	const card = renderCard(true);
	fireEvent.click(card.getByRole("combobox", { name: /Add members/ }));
	const bea = await screen.findByRole("option", { name: /Bea/ });
	fireEvent.click(bea);
	await waitFor(() => {
		expect(bea.getAttribute("aria-selected")).toBe("true");
		expect(bea.getAttribute("aria-disabled")).not.toBe("true");
	});
	fireEvent.click(bea);
	const dialog = await screen.findByRole("dialog", {
		name: "Remove Bea from #Design?",
	});
	expect(setChannelMemberAccess).toHaveBeenCalledTimes(1);
	fireEvent.keyDown(dialog, { key: "Escape", code: "Escape" });
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(card.getByRole("button", { name: /Remove Bea/ })).toBeTruthy();
	expect(setChannelMemberAccess).toHaveBeenCalledTimes(1);
});

test("a failed member or visibility save restores the current access", async () => {
	const card = renderCard(true);
	setChannelMemberAccess.mockRejectedValueOnce(new Error("Offline"));
	updateChannelAccess.mockRejectedValueOnce(new Error("Offline"));
	fireEvent.click(card.getByRole("combobox", { name: /Add members/ }));
	const bea = await screen.findByRole("option", { name: /Bea/ });
	fireEvent.click(bea);
	expect(
		await screen.findByText(/Could not update access for Bea in #Design/),
	).toBeTruthy();
	await waitFor(() => expect(bea.getAttribute("aria-selected")).toBe("false"));
	fireEvent.keyDown(screen.getByLabelText("Find members"), {
		key: "Escape",
		code: "Escape",
	});
	fireEvent.click(
		card.getByRole("button", { name: /Manage access for #Design/ }),
	);
	fireEvent.click(
		await screen.findByRole("menuitemradio", { name: /Everyone/ }),
	);
	expect(
		await screen.findByText(/Could not change access to #Design/),
	).toBeTruthy();
	expect(
		await card.findByRole("button", {
			name: /Manage access for #Design, currently Restricted/,
		}),
	).toBeTruthy();
});

test("the Add members dropdown searches by name and email even in a small workspace", async () => {
	const card = renderCard(true);
	expect(card.queryByText(/owners and admins/i)).toBeNull();
	const add = card.getByRole("combobox", { name: "Add members to #Design" });
	fireEvent.click(add);
	const search = await screen.findByLabelText("Find members");
	expect(screen.getAllByRole("option")).toHaveLength(3);
	fireEvent.change(search, { target: { value: "BEA@" } });
	expect(screen.getAllByRole("option")).toHaveLength(1);
	expect(screen.getByRole("option", { name: /Bea/ })).toBeTruthy();
	fireEvent.change(search, { target: { value: "nobody" } });
	expect(await screen.findByText("No members found.")).toBeTruthy();
	fireEvent.keyDown(search, { key: "Escape", code: "Escape" });
	await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
	fireEvent.click(add);
	expect(await screen.findByLabelText("Find members")).toHaveProperty(
		"value",
		"",
	);
	expect(setChannelMemberAccess).not.toHaveBeenCalled();
});

function renderRestrictedEditor() {
	const client = new QueryClient();
	const members = ["Bea", "Jay"].map((name) => ({
		id: name,
		selected: name === "Bea",
		name,
		email: `${name}@example.com`,
		role: "member" as const,
		automatic: false,
	}));
	getChannelAccess.mockResolvedValueOnce({
		restricted: true,
		members,
	});
	render(
		<QueryClientProvider client={client}>
			<ChannelAccess workspace={workspace} channel={channel} />
			<Toaster theme="light" />
		</QueryClientProvider>,
	);
	return { client, members };
}

test("a full settings draft does not silently restore a member removed by another manager", async () => {
	const { client, members } = renderRestrictedEditor();
	fireEvent.click(await screen.findByRole("checkbox", { name: /Jay/ }));
	const current = {
		restricted: true,
		members: members.map((m) => ({ ...m, selected: false })),
	};
	vi.mocked(getChannelAccess)
		.mockResolvedValueOnce(current)
		.mockResolvedValueOnce({
			...current,
			members: current.members.map((m) => ({
				...m,
				selected: m.name === "Jay",
			})),
		});
	updateChannelAccess.mockResolvedValueOnce(undefined);
	await client.invalidateQueries({
		queryKey: channelAccessOptions(api, workspace, channel).queryKey,
	});
	await waitFor(() =>
		expect(screen.getByRole("checkbox", { name: /Bea/ })).toHaveProperty(
			"checked",
			false,
		),
	);
	expect(screen.getByRole("checkbox", { name: /Jay/ })).toHaveProperty(
		"checked",
		true,
	);
	const save = screen.getByRole("button", { name: "Save changes" });
	fireEvent.click(save);
	await waitFor(() =>
		expect(updateChannelAccess).toHaveBeenCalledWith({
			organizationId: workspace.id,
			channelId: channel.id,
			wasRestricted: true,
			grant: ["Jay"],
			revoke: [],
		}),
	);
	await waitFor(() => expect(save).toHaveProperty("disabled", true));
	expect(getChannelAccess).toHaveBeenCalledTimes(3);
});

test("a rejected visibility change refreshes the editor before another save", async () => {
	const { members } = renderRestrictedEditor();
	updateChannelAccess.mockRejectedValueOnce(
		Object.assign(new Error("Conflict"), { code: "CHANNEL_ACCESS_CONFLICT" }),
	);
	getChannelAccess.mockResolvedValueOnce({
		restricted: false,
		members: members.map((m) => ({ ...m, selected: false })),
	});
	fireEvent.click(await screen.findByRole("checkbox", { name: /Jay/ }));
	fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
	await screen.findByText(
		"Channel visibility changed. Review access and try again.",
	);
	await waitFor(() =>
		expect(screen.getByRole("radio", { name: /Everyone/ })).toHaveProperty(
			"checked",
			true,
		),
	);
	expect(screen.getByRole("button", { name: "Save changes" })).toHaveProperty(
		"disabled",
		true,
	);
	expect(screen.queryByRole("checkbox", { name: /Jay/ })).toBeNull();
});
