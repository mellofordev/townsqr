import { useInfiniteQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { notificationsOptions } from "@townsqr/client/notifications";
import type { Notification } from "@townsqr/contract/notifications";
import type { Conversation } from "@townsqr/contract/posts";
import type { Channel, Workspace } from "@townsqr/contract/workspace";
import { type ReactNode, useContext } from "react";
import { Avatar } from "#/components/avatar.tsx";
import { TownIcon } from "#/components/icons.tsx";
import {
	destination,
	KindBadge,
	summary,
} from "#/features/activity/activity-list.tsx";
import { PostTime } from "#/features/feed/post-time.tsx";
import { CallContext } from "#/features/town/use-call.ts";
import { api } from "#/lib/api.ts";
import { channelLink, postLink } from "#/lib/links.ts";
import { cn } from "#/lib/utils.ts";
import { useNow } from "#/store/clock.ts";
import { useOpenProfile } from "#/store/profile.ts";

const hour = 60 * 60 * 1000;
const week = 7 * 24 * hour;

function Section({
	title,
	action,
	children,
}: {
	title: string;
	action?: ReactNode;
	children: ReactNode;
}) {
	return (
		<section aria-label={title} className="px-4 py-4">
			<header className="mb-3 flex items-center justify-between">
				<h2 className="text-xs font-medium text-muted-foreground">{title}</h2>
				{action}
			</header>
			{children}
		</section>
	);
}

function Stat({ value, label }: { value: number; label: string }) {
	return (
		<div className="min-w-0">
			<p className="text-lg font-semibold tracking-[-0.02em] tabular-nums">
				{value}
			</p>
			<p className="truncate text-xs text-muted-foreground">{label}</p>
		</div>
	);
}

function plural(count: number, one: string, many: string) {
	return count === 1 ? one : many;
}

function Summary({
	workspace,
	channel,
	entries,
}: {
	workspace: Workspace;
	channel: Channel | null;
	entries: Conversation[];
}) {
	const since = useNow((now) => now - (now % hour)) - week;
	const recent = entries.filter((entry) => entry.createdAt.getTime() >= since);
	const comments = recent.reduce(
		(total, entry) => total + entry.commentCount,
		0,
	);
	const towns = recent.filter((entry) => entry.town).length;
	const live = entries.find((entry) => entry.town?.status === "live");
	const call = useContext(CallContext);
	const joined = !!live && call?.channel?.id === live.channelId;
	const activity = new Map<string, number>();
	for (const entry of recent)
		activity.set(
			entry.channelId,
			(activity.get(entry.channelId) ?? 0) + 1 + entry.commentCount,
		);
	const active = [...activity.entries()]
		.sort((a, b) => b[1] - a[1])
		.flatMap(([id]) => workspace.channels.filter((item) => item.id === id))
		.slice(0, 3);
	const liveChannel =
		live && workspace.channels.find((item) => item.id === live.channelId);
	return (
		<Section title={channel ? `This week in #${channel.name}` : "This week"}>
			<div className="grid grid-cols-3 gap-3">
				<Stat
					value={recent.length}
					label={plural(recent.length, "post", "posts")}
				/>
				<Stat
					value={comments}
					label={plural(comments, "comment", "comments")}
				/>
				<Stat value={towns} label={plural(towns, "Town", "Towns")} />
			</div>
			{live && liveChannel && (
				<Link
					{...postLink(workspace.slug, null, live.id)}
					className="ui-row mt-4 flex items-center gap-2.5 rounded-lg bg-foreground/[0.04] px-3 py-2 text-sm font-medium outline-none hover:bg-foreground/[0.07] focus-visible:ring-2 focus-visible:ring-ring/50"
				>
					<TownIcon className="size-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
					<span className="min-w-0 flex-1 truncate">
						{joined ? "You’re in" : "Town live in"} #{liveChannel.name}
					</span>
					<span
						className={cn(
							"shrink-0 text-xs",
							joined
								? "text-muted-foreground"
								: "text-emerald-700 dark:text-emerald-400",
						)}
					>
						{joined ? "Open" : "Join"}
					</span>
				</Link>
			)}
			{!channel && active.length > 0 && (
				<div className="mt-4">
					<p className="mb-2 text-xs text-muted-foreground">Most active</p>
					<div className="flex flex-wrap gap-1.5">
						{active.map((item) => (
							<Link
								key={item.id}
								{...channelLink(workspace.slug, item.slug)}
								className="rounded-full bg-foreground/[0.05] px-2.5 py-1 text-xs font-medium outline-none hover:bg-foreground/[0.09] focus-visible:ring-2 focus-visible:ring-ring/50"
							>
								#{item.name}
							</Link>
						))}
					</div>
				</div>
			)}
		</Section>
	);
}

function RecentActivity({
	workspace,
	items,
}: {
	workspace: Workspace;
	items: Notification[];
}) {
	return (
		<Section
			title="Recent activity"
			action={
				<Link
					to="/$workspace/activity"
					params={{ workspace: workspace.slug }}
					className="rounded-sm text-xs text-muted-foreground hover:text-foreground"
				>
					See all
				</Link>
			}
		>
			{items.length ? (
				<ul className="-mx-2 grid">
					{items.map((item) => {
						const channel = workspace.channels.find(
							(c) => c.id === item.channelId,
						);
						const target = destination(workspace, item);
						const body = (
							<>
								<span className="relative mt-0.5 shrink-0">
									<Avatar
										name={item.actor.name}
										image={item.actor.image}
										className="size-7 text-[10px]"
									/>
									<KindBadge kind={item.kind} small />
								</span>
								<span className="min-w-0 flex-1 text-sm leading-snug">
									<span className="line-clamp-2">
										<span className="font-medium">{item.actor.name}</span>{" "}
										<span className="text-muted-foreground">
											{summary(
												item,
												channel ? `#${channel.name}` : "a channel",
											)}
										</span>
									</span>
									<span className="text-xs text-muted-foreground tabular-nums">
										<PostTime date={new Date(item.createdAt)} />
									</span>
								</span>
								{!item.read && (
									<span
										aria-hidden="true"
										className="mt-2 size-1.5 shrink-0 rounded-full bg-primary"
									/>
								)}
							</>
						);
						const className =
							"ui-row flex items-start gap-2.5 rounded-lg px-2 py-2 outline-none hover:bg-foreground/[0.04] focus-visible:ring-2 focus-visible:ring-ring/50";
						return (
							<li key={item.id}>
								{target ? (
									<Link {...target} className={className}>
										{body}
									</Link>
								) : (
									<div className={className}>{body}</div>
								)}
							</li>
						);
					})}
				</ul>
			) : (
				<p className="text-sm text-muted-foreground">
					Mentions, replies and messages for you show up here.
				</p>
			)}
		</Section>
	);
}

export function FeedRail({
	workspace,
	channel,
	entries,
}: {
	workspace: Workspace;
	channel: Channel | null;
	entries: Conversation[];
}) {
	const profile = useOpenProfile();
	const notifications = useInfiniteQuery(notificationsOptions(api, workspace));
	const items = (notifications.data?.pages[0]?.items ?? [])
		.filter((item) => !channel || item.channelId === channel.id)
		.slice(0, 5);
	const activity = !channel || items.length > 0;
	if (!entries.length && !activity) return null;
	return (
		<aside
			aria-label="Summary"
			className={cn(
				"hidden w-80 shrink-0 overflow-y-auto overscroll-contain pt-[5.25rem] pr-8 pb-6 pl-2",
				!profile && "xl:block",
			)}
		>
			<div className="divide-y rounded-2xl border">
				{entries.length > 0 && (
					<Summary workspace={workspace} channel={channel} entries={entries} />
				)}
				{activity && <RecentActivity workspace={workspace} items={items} />}
			</div>
		</aside>
	);
}
