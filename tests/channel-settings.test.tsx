// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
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
import { AccessForm } from "#/components/channel-access.tsx";
import { DeleteAction } from "#/components/delete-menu.tsx";
import { Feed } from "#/components/feed.tsx";
import { ChannelMenu } from "#/components/workspace.tsx";
import { channelId, postId, workspaceId } from "#/lib/model.ts";
import { deleteChannel, type Workspace } from "#/lib/workspace.ts";

vi.mock("#/lib/workspace.ts", () => ({
	deleteChannel: vi.fn(),
	workspaceOptions: () => ({ queryKey: ["workspace"] }),
}));
vi.mock("#/lib/feed.ts", () => ({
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
vi.mock("#/lib/knowledge.ts", () => ({}));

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
	const onSave = vi.fn().mockRejectedValueOnce(new Error("Offline"));
	render(
		<QueryClientProvider client={new QueryClient()}>
			<AccessForm access={access} onSave={onSave} />
		</QueryClientProvider>,
	);
	const save = screen.getByRole("button", { name: "Save changes" });
	expect(save).toHaveProperty("disabled", true);
	fireEvent.click(screen.getByRole("radio", { name: /Restricted/ }));
	const admin = screen.getByRole("checkbox", { name: /Alex/ });
	expect(admin).toHaveProperty("checked", true);
	expect(admin).toHaveProperty("disabled", true);
	const member = screen.getByRole("checkbox", { name: /Bea/ });
	fireEvent.click(member);
	fireEvent.click(save);
	expect(await screen.findByRole("alert")).toBeTruthy();
	expect(onSave.mock.calls[0]?.[0]).toEqual(["b"]);
	expect(member).toHaveProperty("checked", true);
	fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
	expect(screen.getByRole("radio", { name: /Everyone/ })).toHaveProperty(
		"checked",
		true,
	);
	expect(save).toHaveProperty("disabled", true);
});
