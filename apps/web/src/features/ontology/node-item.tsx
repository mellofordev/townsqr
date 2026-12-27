import { Link } from "@tanstack/react-router";
import { relationLabel } from "@townsqr/client/ontology";
import type {
	LinkType,
	NodeStatus,
	OntologyNode,
} from "@townsqr/contract/ontology";
import { Avatar } from "#/components/avatar.tsx";
import {
	ArrowBendDownRightIcon,
	ArrowSquareOutIcon,
	ChatTextIcon,
	FileIcon,
	ImageIcon,
	VideoCameraIcon,
	WaveformIcon,
} from "#/components/icons.tsx";
import { PostText } from "#/components/post-text.tsx";
import { ontologyLink, postLink } from "#/lib/links.ts";
import { cn } from "#/lib/utils.ts";
import { useWorkspace } from "#/store/workspace.ts";

const statuses: Record<NodeStatus, { label: string; className: string }> = {
	open_question: {
		label: "Open question",
		className:
			"bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
	},
	answered: {
		label: "Answered",
		className:
			"bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
	},
	decision: {
		label: "Decision",
		className: "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300",
	},
	superseded: {
		label: "Superseded",
		className: "bg-zinc-200 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400",
	},
	stale: {
		label: "Unanswered",
		className: "bg-foreground/[0.06] text-muted-foreground",
	},
};

export const statusOptions = Object.entries(statuses).map(
	([value, { label }]) => ({ value: value as NodeStatus, label }),
);

export function StatusBadge({ status }: { status: NodeStatus | null }) {
	if (!status) return null;
	const { label, className } = statuses[status];
	return (
		<span
			className={cn(
				"shrink-0 rounded-full px-1.5 py-px text-[11px] leading-4 font-medium",
				className,
			)}
		>
			{label}
		</span>
	);
}

export function KindIcon({
	node,
	className,
}: {
	node: OntologyNode;
	className?: string;
}) {
	const Icon = kindIcon(node);
	return <Icon className={className} weight="bold" />;
}

function kindIcon(node: OntologyNode) {
	const preview = node.attachment?.preview ?? "";
	if (node.kind === "town") return WaveformIcon;
	if (node.kind === "reply") return ArrowBendDownRightIcon;
	if (node.kind !== "artifact") return ChatTextIcon;
	if (preview.startsWith("image/")) return ImageIcon;
	if (preview.startsWith("video/")) return VideoCameraIcon;
	return FileIcon;
}

export function sourceLink(workspace: string, node: OntologyNode) {
	return postLink(
		workspace,
		node.channel.slug,
		node.threadId,
		node.postId !== node.threadId ? node.postId : undefined,
	);
}

export function NodeItem({
	node,
	relation,
	active,
}: {
	node: OntologyNode;
	relation?: { type: LinkType; incoming: boolean };
	active?: boolean;
}) {
	const workspace = useWorkspace();
	return (
		<article
			className={cn(
				"group relative rounded-lg p-3 text-sm hover:bg-foreground/[0.035]",
				active && "bg-foreground/[0.05]",
			)}
		>
			{relation && (
				<p className="mb-1 text-xs font-medium text-muted-foreground first-letter:uppercase">
					{relationLabel(relation.type, relation.incoming)}
				</p>
			)}
			<div className="flex min-w-0 items-center gap-2">
				<Avatar
					name={node.author.name}
					image={node.author.memberId === null ? undefined : node.author.image}
					small
				/>
				<Link
					{...ontologyLink(workspace.slug, node.id)}
					className="min-w-0 flex-1 truncate font-semibold outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
				>
					{node.author.name}
				</Link>
				<StatusBadge status={node.status} />
				<time
					className="shrink-0 text-xs text-muted-foreground"
					dateTime={node.createdAt.toISOString()}
				>
					{node.createdAt.toLocaleDateString(undefined, {
						month: "short",
						day: "numeric",
					})}
				</time>
			</div>
			<p
				className={cn(
					"mt-1.5 line-clamp-3 whitespace-pre-wrap [overflow-wrap:anywhere]",
					node.status === "superseded" && "text-muted-foreground",
				)}
			>
				{node.kind === "artifact" && (
					<KindIcon
						node={node}
						className="mr-1 inline size-3.5 align-[-2px] text-muted-foreground"
					/>
				)}
				<PostText
					inline
					body={node.text || "Attachment"}
					mentions={node.mentions.flatMap((person) =>
						person.memberId
							? [{ memberId: person.memberId, name: person.name }]
							: [],
					)}
				/>
			</p>
			<div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
				<span className="min-w-0 truncate">
					{node.kind === "reply" ? "Reply in " : ""}#{node.channel.name}
				</span>
				<Link
					{...sourceLink(workspace.slug, node)}
					className="relative z-10 ml-auto inline-flex shrink-0 items-center gap-1 rounded px-1 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
					aria-label={`Open message by ${node.author.name} in #${node.channel.name}`}
				>
					Open
					<ArrowSquareOutIcon className="size-3.5" />
				</Link>
			</div>
		</article>
	);
}
