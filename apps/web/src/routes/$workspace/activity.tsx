import { useInfiniteQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { notificationsOptions } from "@townsqr/client/notifications";
import type { Notification } from "@townsqr/contract/notifications";
import { useState } from "react";
import { EmptyState } from "#/components/empty-state.tsx";
import { ChecksIcon } from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import { ScrollArea } from "#/components/ui/scroll-area.tsx";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "#/components/ui/tabs.tsx";
import { ActivityList } from "#/features/activity/activity-list.tsx";
import { useMarkRead } from "#/features/activity/use-activity.ts";
import { WorkspacePanel } from "#/features/workspace/shell.tsx";
import { api } from "#/lib/api.ts";
import { useWorkspace } from "#/store/workspace.ts";

export const Route = createFileRoute("/$workspace/activity")({
	loader: ({ context }) =>
		context.queryClient.prefetchInfiniteQuery(
			notificationsOptions(api, context.workspace),
		),
	component: ActivityPage,
	head: () => ({ meta: [{ title: "Activity | Townsqr" }] }),
});

const filters = {
	all: { label: "All", kinds: null },
	mentions: { label: "Mentions", kinds: ["mention", "reply"] },
	messages: { label: "Messages", kinds: ["dm"] },
} satisfies Record<
	string,
	{ label: string; kinds: Notification["kind"][] | null }
>;

type Filter = keyof typeof filters;

function ActivityPage() {
	const workspace = useWorkspace();
	const result = useInfiniteQuery(notificationsOptions(api, workspace));
	const markRead = useMarkRead(workspace);
	const [filter, setFilter] = useState<Filter>("all");
	const all = result.data?.pages.flatMap((page) => page.items) ?? [];
	const kinds: readonly Notification["kind"][] | null = filters[filter].kinds;
	const items = kinds ? all.filter((item) => kinds.includes(item.kind)) : all;
	const unread = result.data?.pages[0]?.unread ?? 0;

	function renderItems() {
		if (items.length)
			return <ActivityList workspace={workspace} items={items} />;
		if (all.length)
			return (
				<p className="m-auto text-sm text-muted-foreground">
					Nothing in {filters[filter].label.toLowerCase()} yet.
				</p>
			);
		if (result.isPending)
			return (
				<p className="m-auto text-sm text-muted-foreground">
					Loading activity…
				</p>
			);
		if (result.isError)
			return (
				<Button
					variant="outline"
					className="m-auto"
					onClick={() => void result.refetch()}
				>
					Couldn’t load activity. Try again
				</Button>
			);
		return (
			<EmptyState painting="activity" title="You’re all caught up">
				Mentions, replies to your threads and direct messages show up here so
				nothing slips past you.
			</EmptyState>
		);
	}

	return (
		<Tabs
			value={filter}
			onValueChange={(next: Filter) => setFilter(next)}
			className="contents"
		>
			<WorkspacePanel
				title={
					<>
						<h1 className="truncate px-1 text-md font-medium">Activity</h1>
						<TabsList aria-label="Filter activity" className="ml-2 gap-0.5">
							{(Object.keys(filters) as Filter[]).map((key) => (
								<TabsTrigger key={key} value={key} className="rounded-lg">
									{filters[key].label}
								</TabsTrigger>
							))}
						</TabsList>
					</>
				}
				actions={
					<Button
						variant="ghost"
						size="sm"
						disabled={!unread || markRead.isPending}
						onClick={() => markRead.mutate({ kind: "all" })}
					>
						<ChecksIcon />
						Mark all read
					</Button>
				}
			>
				<ScrollArea viewport={<section aria-label="Activity" />}>
					<div className="mx-auto flex min-h-full w-full max-w-[46rem] flex-col gap-4 px-2 pt-4 pb-10 sm:px-4">
						<TabsContent value={filter} className="flex flex-1 flex-col">
							{renderItems()}
						</TabsContent>
						{result.hasNextPage && (
							<Button
								variant="secondary"
								className="mx-auto"
								disabled={result.isFetchingNextPage}
								onClick={() => void result.fetchNextPage()}
							>
								{result.isFetchNextPageError ? "Try loading more" : "Load more"}
							</Button>
						)}
					</div>
				</ScrollArea>
			</WorkspacePanel>
		</Tabs>
	);
}
