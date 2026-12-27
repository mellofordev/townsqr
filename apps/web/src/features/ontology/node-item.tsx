import { Link } from "@tanstack/react-router";
import { relationLabel } from "@townsqr/client/ontology";
import type { OntologyNode, Relation } from "@townsqr/contract/ontology";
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
	relation?: { type: Relation; incoming: boolean };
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
			<p className="mt-1.5 line-clamp-3 whitespace-pre-wrap [overflow-wrap:anywhere]">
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
