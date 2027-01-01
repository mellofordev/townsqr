import { Link } from "@tanstack/react-router";
import type { Notification } from "@townsqr/contract/notifications";
import type { Workspace } from "@townsqr/contract/workspace";
import { Avatar } from "#/components/avatar.tsx";
import {
	ArrowBendUpLeftIcon,
	AtIcon,
	BellRingingIcon,
	ChatCircleIcon,
	ChatTextIcon,
	type Icon,
} from "#/components/icons.tsx";
import { dayLabel, PostTime } from "#/features/feed/post-time.tsx";
import { postLink } from "#/lib/links.ts";
import { cn } from "#/lib/utils.ts";
import { useToday } from "#/store/clock.ts";
import { useMarkRead } from "./use-activity.ts";

export function summary(item: Notification, channel: string) {
	switch (item.kind) {
		case "mention":
			return `mentioned you in ${channel}`;
		case "reply":
			return `replied in a thread in ${channel}`;
		case "post":
			return `posted in ${channel}`;
		case "dm":
			return "sent you a message";
		case "ring":
			return `is ringing you to join Town in ${channel}`;
	}
}

export function destination(workspace: Workspace, item: Notification) {
	if (item.kind === "dm")
		return {
			to: "/$workspace/dm/{-$memberId}",
			params: { workspace: workspace.slug, memberId: item.actor.memberId },
		} as const;
	const channel = workspace.channels.find((c) => c.id === item.channelId);
	const postId = item.rootId ?? item.postId;
	if (!postId) return null;
	return postLink(
		workspace.slug,
		channel?.slug ?? null,
		postId,
		item.rootId ? (item.postId ?? undefined) : undefined,
	);
}

const kinds = {
	mention: {
		icon: AtIcon,
		color: "text-amber-600 dark:text-amber-400",
	},
	reply: {
		icon: ArrowBendUpLeftIcon,
		color: "text-blue-600 dark:text-blue-400",
	},
	post: {
		icon: ChatTextIcon,
		color: "text-sky-600 dark:text-sky-400",
	},
	dm: {
		icon: ChatCircleIcon,
		color: "text-violet-600 dark:text-violet-400",
	},
	ring: {
		icon: BellRingingIcon,
		color: "text-emerald-600 dark:text-emerald-400",
	},
} satisfies Record<Notification["kind"], { icon: Icon; color: string }>;

export function KindBadge({
	kind,
	small,
}: {
	kind: Notification["kind"];
	small?: boolean;
}) {
	const { icon: Glyph, color } = kinds[kind];
	return (
		<span
			className={cn(
				"absolute grid place-items-center rounded-full bg-(--feed)",
				small ? "-right-1 -bottom-1 size-4" : "-right-1.5 -bottom-1.5 size-6",
				color,
			)}
		>
			<Glyph weight="bold" className={small ? "size-3" : "size-4"} />
		</span>
	);
}

const verbs: Record<Notification["kind"], string> = {
	mention: "mentioned you",
	reply: "replied in a thread",
	post: "posted",
	dm: "sent you a message",
	ring: "is ringing you to join a Town",
};

function place(item: Notification, channel?: string) {
	if (item.kind === "dm") return "Direct message";
	return channel ? `#${channel}` : "A channel";
}

function ActivityRow({
	workspace,
	item,
}: {
	workspace: Workspace;
	item: Notification;
}) {
	const markRead = useMarkRead(workspace);
	const channel = workspace.channels.find((c) => c.id === item.channelId);
	const target = destination(workspace, item);
	const content = (
		<>
			<span className="relative mt-0.5 shrink-0">
				<Avatar
					name={item.actor.name}
					image={item.actor.image}
					className="size-10 text-xs"
				/>
				<KindBadge kind={item.kind} />
			</span>
			<span className="min-w-0 flex-1">
				<span className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
					<span className="truncate">{place(item, channel?.name)}</span>
					<span aria-hidden="true">·</span>
					<span className="shrink-0 tabular-nums">
						<PostTime date={new Date(item.createdAt)} />
					</span>
				</span>
				<span className="mt-0.5 block text-[15px] leading-snug">
					{!item.read && <span className="sr-only">Unread: </span>}
					<span className={item.read ? "font-medium" : "font-semibold"}>
						{item.actor.name}
					</span>{" "}
					<span className="text-muted-foreground">{verbs[item.kind]}</span>
				</span>
				{item.preview && (
					<span
						className={cn(
							"mt-1.5 line-clamp-2 border-l-2 border-foreground/10 pl-3 text-[15px] leading-relaxed",
							item.read ? "text-foreground/65" : "text-foreground/90",
						)}
					>
						{item.preview}
					</span>
				)}
			</span>
			<span
				aria-hidden="true"
				className={cn(
					"mt-2 size-2 shrink-0 rounded-full",
					item.read ? "bg-transparent" : "bg-primary",
				)}
			/>
		</>
	);
	const className =
		"ui-row flex w-full items-start gap-3.5 rounded-xl px-3 py-3 text-left outline-none hover:bg-foreground/[0.035] focus-visible:ring-2 focus-visible:ring-ring/60";
	const read = () => {
		if (!item.read) markRead.mutate({ kind: "ids", ids: [item.id] });
	};
	return target ? (
		<Link {...target} className={className} onClick={read}>
			{content}
		</Link>
	) : (
		<button type="button" className={className} onClick={read}>
			{content}
		</button>
	);
}

export function ActivityList({
	workspace,
	items,
}: {
	workspace: Workspace;
	items: Notification[];
}) {
	const today = useToday();
	const groups: { label: string; items: Notification[] }[] = [];
	for (const item of items) {
		const label = dayLabel(new Date(item.createdAt), today);
		const last = groups.at(-1);
		if (last?.label === label) last.items.push(item);
		else groups.push({ label, items: [item] });
	}
	return (
		<div className="grid gap-5">
			{groups.map((group) => (
				<section key={group.label} aria-label={group.label}>
					<h2 className="px-3 pb-1 text-xs font-medium text-muted-foreground">
						{group.label}
					</h2>
					<ul className="grid gap-0.5">
						{group.items.map((item) => (
							<li key={item.id}>
								<ActivityRow workspace={workspace} item={item} />
							</li>
						))}
					</ul>
				</section>
			))}
		</div>
	);
}
