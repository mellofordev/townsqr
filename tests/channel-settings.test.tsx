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
import { afterEach, expect, test, vi } from "vitest";
import { DeleteAction } from "#/components/delete-menu.tsx";
import { Feed } from "#/components/feed/feed.tsx";
import { ChannelAccess } from "#/components/settings/channel-access.tsx";
import { WorkspaceChannelAccess } from "#/components/settings/workspace-channel-access.tsx";
import { Toaster } from "#/components/ui/sonner.tsx";
import { ChannelMenu } from "#/components/workspace/channel-menu.tsx";
import {
	getChannelAccess,
	setChannelMemberAccess,
	updateChannelAccess,
} from "#/functions/channel-access.ts";
import { deleteChannel } from "#/functions/channels.ts";
import { channelAccessOptions } from "#/store/access.ts";
import { userKeys, workspaceKeys } from "#/store/query-keys.ts";
import { channelId, postId, workspaceId } from "#/types/model.ts";
import type { Workspace } from "#/types/workspace.ts";

vi.mock("#/functions/workspace.ts", () => ({}));
vi.mock("#/functions/workspace-admin.ts", () => ({}));
vi.mock("#/functions/channels.ts", () => ({ deleteChannel: vi.fn() }));
vi.mock("#/functions/channel-access.ts", () => ({
	getChannelAccess: vi.fn(),
	setChannelMemberAccess: vi.fn(),
	updateChannelAccess: vi.fn(),
}));
vi.mock("#/functions/feed.ts", () => ({}));
vi.mock("#/store/feed.ts", async (original) => ({
	...(await original<typeof import("#/store/feed.ts")>()),
	feedOptions: ({ postId }: { postId?: number }) => ({
		queryKey: ["cached-feed", postId],
		initialData: {
			pages: [
				{
					posts: [
						{
							id: 1,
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
vi.mock("#/functions/knowledge.ts", () => ({}));

const channel = {
	id: channelId.parse("c1"),
	name: "Design",
	slug: "design",
	restricted: false,
};
const workspace: Workspace = {
	id: workspaceId.parse("w1"),
	name: "Studio",
	role: "admin",
	canManageWorkspace: true,
	inviteCode: null,
	user: { id: "a", name: "Alex", email: "a@example.com" },
	channels: [channel],
	choices: [],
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
			component: () => <ChannelMenu channel={channel} />,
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
	).toBe("/settings/channels/c1");
	expect(
		menu.getByRole("menuitem", { name: "Manage access" }).getAttribute("href"),
	).toBe("/settings/channels/c1?tab=access");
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
			data: { organizationId: workspace.id, channelId: channel.id },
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
					postId={postId.parse(1)}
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
	expect(screen.getByText("No posts yet")).toBeTruthy();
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
				role: "admin",
				automatic: true,
				selected: false,
			},
			{
				id: "b",
				name: "Bea",
				email: "b@example.com",
				role: "member",
				automatic: false,
				selected: false,
			},
		],
	};
	vi.mocked(getChannelAccess).mockResolvedValueOnce(access);
	vi.mocked(updateChannelAccess).mockRejectedValueOnce(new Error("Offline"));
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
	expect(vi.mocked(updateChannelAccess).mock.calls[0]?.[0].data).toEqual({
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
		role: i ? "member" : "admin",
		automatic: i === 0,
		channelIds: [] as string[],
	}));
	vi.mocked(updateChannelAccess).mockImplementation(async ({ data }) => {
		current = {
			...current,
			channels: current.channels.map((c) =>
				c.id === data.channelId
					? { ...c, restricted: "restricted" in data && data.restricted }
					: c,
			),
		};
		return { status: "updated" };
	});
	vi.mocked(setChannelMemberAccess).mockResolvedValue(undefined);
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
		data: {
			organizationId: workspace.id,
			channelId: channel.id,
			restricted: true,
		},
	});
	expect(
		await card.findByRole("button", { name: /Add members to #Design/ }),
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
		data: {
			organizationId: workspace.id,
			channelId: channel.id,
			restricted: false,
		},
	});
});

test("adding two members in quick succession saves both, and a chip removes only its member", async () => {
	const card = renderCard(true);
	let finishFirst = () => {};
	vi.mocked(setChannelMemberAccess).mockImplementationOnce(
		() =>
			new Promise<void>((resolve) => {
				finishFirst = resolve;
			}),
	);
	fireEvent.click(card.getByRole("button", { name: "Add members to #Design" }));
	expect(card.queryByRole("checkbox", { name: /Alex/ })).toBeNull();
	const bea = card.getByRole("checkbox", { name: /Bea/ });
	const jay = card.getByRole("checkbox", { name: /Jay/ });
	fireEvent.click(bea);
	fireEvent.click(jay);
	await waitFor(() => expect(setChannelMemberAccess).toHaveBeenCalledTimes(2));
	expect(bea).toHaveProperty("checked", true);
	expect(jay).toHaveProperty("checked", true);
	finishFirst();
	await waitFor(() => expect(bea.getAttribute("aria-disabled")).toBe("false"));
	fireEvent.keyDown(jay, { key: "Escape" });
	const remove = card.getByRole("button", { name: /Remove Bea/ });
	fireEvent.click(remove);
	await waitFor(() =>
		expect(card.queryByRole("button", { name: /Remove Bea/ })).toBeNull(),
	);
	expect(card.getByRole("button", { name: /Remove Jay/ })).toBeTruthy();
	const target = { organizationId: workspace.id, channelId: channel.id };
	expect(
		vi.mocked(setChannelMemberAccess).mock.calls.map(([args]) => args.data),
	).toEqual([
		{ ...target, memberId: "Bea", granted: true },
		{ ...target, memberId: "Jay", granted: true },
		{ ...target, memberId: "Bea", granted: false },
	]);
	expect(updateChannelAccess).not.toHaveBeenCalled();
});

test("a failed member or visibility save restores the current access", async () => {
	const card = renderCard(true);
	vi.mocked(setChannelMemberAccess).mockRejectedValueOnce(new Error("Offline"));
	vi.mocked(updateChannelAccess).mockRejectedValueOnce(new Error("Offline"));
	fireEvent.click(card.getByRole("button", { name: /Add members/ }));
	const bea = card.getByRole("checkbox", { name: /Bea/ });
	fireEvent.click(bea);
	expect(
		await screen.findByText(/Could not update access for Bea in #Design/),
	).toBeTruthy();
	await waitFor(() => expect(bea).toHaveProperty("checked", false));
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

function renderRestrictedEditor() {
	const client = new QueryClient();
	const members = ["Bea", "Jay"].map((name) => ({
		id: name,
		selected: name === "Bea",
		name,
		email: `${name}@example.com`,
		role: "member",
		automatic: false,
	}));
	vi.mocked(getChannelAccess).mockResolvedValueOnce({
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
	vi.mocked(updateChannelAccess).mockResolvedValueOnce({ status: "updated" });
	await client.invalidateQueries({
		queryKey: channelAccessOptions(workspace, channel).queryKey,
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
			data: {
				organizationId: workspace.id,
				channelId: channel.id,
				wasRestricted: true,
				grant: ["Jay"],
				revoke: [],
			},
		}),
	);
	await waitFor(() => expect(save).toHaveProperty("disabled", true));
	expect(getChannelAccess).toHaveBeenCalledTimes(3);
});

test("a rejected visibility change refreshes the editor before another save", async () => {
	const { members } = renderRestrictedEditor();
	vi.mocked(updateChannelAccess).mockResolvedValueOnce({ status: "conflict" });
	vi.mocked(getChannelAccess).mockResolvedValueOnce({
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
