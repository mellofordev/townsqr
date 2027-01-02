import { useMutation, useQuery } from "@tanstack/react-query";
import { reactorOptions } from "@townsqr/client/feed";
import { shortcode } from "@townsqr/contract/emoji";
import type { Emoji, Post } from "@townsqr/contract/posts";
import type { Workspace } from "@townsqr/contract/workspace";
import { toast } from "sonner";
import { Avatar } from "#/components/avatar.tsx";
import { Emoji as EmojiGlyph } from "#/components/emoji.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	createHoverCardHandle,
	HoverCard,
	HoverCardContent,
	HoverCardTrigger,
} from "#/components/ui/hover-card.tsx";
import { api } from "#/lib/api.ts";
import { cn } from "#/lib/utils.ts";

type ReactionProps = { entry: Post; workspace: Workspace };

export function useReaction({ entry, workspace }: ReactionProps) {
	return useMutation({
		mutationFn: (emoji: Emoji) =>
			api.posts.react({
				organizationId: workspace.id,
				postId: entry.id,
				emoji,
				active: !entry.reactions.some((r) => r.emoji === emoji && r.mine),
			}),
		onError: () => {
			toast.error("Reaction failed. Try again.", { id: "reaction" });
		},
	});
}

const visibleRows = 6;

function Reactors({
	entry,
	workspace,
	reaction: { emoji, count },
}: ReactionProps & { reaction: Post["reactions"][number] }) {
	const { data, isError } = useQuery(
		reactorOptions(api, workspace, entry.id, emoji),
	);
	if (isError)
		return (
			<p className="px-1 text-muted-foreground">Could not load reactions.</p>
		);
	const more = data ? count - data.length : 0;
	return (
		<>
			{shortcode(emoji) !== null && (
				<p className="px-1 pb-1 text-xs text-muted-foreground">{emoji}</p>
			)}
			<ul
				aria-busy={!data}
				className="max-h-60 overflow-y-auto overscroll-contain"
			>
				{data
					? data.map((person) => (
							<li
								key={person.memberId}
								className="flex h-8 items-center gap-2 px-1"
							>
								<Avatar
									small
									name={person.name}
									image={person.image}
									agent={person.agent}
								/>
								<span className="truncate">
									{person.memberId === workspace.user.memberId
										? "You"
										: person.name}
								</span>
							</li>
						))
					: Array.from({ length: Math.min(count, visibleRows) }, (_, row) => (
							<li
								// biome-ignore lint/suspicious/noArrayIndexKey: identical placeholders
								key={row}
								className="flex h-8 items-center gap-2 px-1"
							>
								<span className="size-6 rounded-full bg-foreground/[0.07]" />
								<span className="h-2.5 w-20 rounded-full bg-foreground/[0.07]" />
							</li>
						))}
			</ul>
			{more > 0 && (
				<p className="px-1 pt-1 text-xs text-muted-foreground">
					{data?.length ? `and ${more} more` : `${more} no longer here`}
				</p>
			)}
		</>
	);
}

const reactorsCard = createHoverCardHandle<{
	entry: Post;
	reaction: Post["reactions"][number];
}>();

export function Reactions({ entry, workspace }: ReactionProps) {
	const change = useReaction({ entry, workspace });
	return entry.reactions.map((reaction) => (
		<HoverCardTrigger
			key={reaction.emoji}
			handle={reactorsCard}
			payload={{ entry, reaction }}
			render={
				<Button
					type="button"
					size="xs"
					variant="secondary"
					className={cn(
						"h-6 gap-1 rounded-full bg-foreground/[0.045] px-2 text-xs font-medium tabular-nums text-muted-foreground hover:bg-foreground/[0.08] pointer-coarse:h-8",
						reaction.mine &&
							"bg-foreground/[0.1] text-foreground hover:bg-foreground/[0.14]",
					)}
					aria-pressed={reaction.mine}
					focusableWhenDisabled
					disabled={change.isPending}
					onClick={() => change.mutate(reaction.emoji)}
				/>
			}
		>
			<EmojiGlyph
				value={reaction.emoji}
				className="pointer-events-none size-4"
			/>{" "}
			{reaction.count}
		</HoverCardTrigger>
	));
}

export function ReactorsCard({ workspace }: { workspace: Workspace }) {
	return (
		<HoverCard handle={reactorsCard}>
			{({ payload }) =>
				payload && (
					<HoverCardContent className="w-52">
						<Reactors workspace={workspace} {...payload} />
					</HoverCardContent>
				)
			}
		</HoverCard>
	);
}
