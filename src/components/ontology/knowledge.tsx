import { Link, useHydrated } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Avatar } from "#/components/avatar.tsx";
import { conceptSpans } from "#/lib/ontology.ts";
import type { KnowledgeSource } from "#/types/knowledge.ts";
import { type Mention, matchesMention } from "#/types/posts.ts";

// Parse the small set of shortcuts offered by the toolbar as text nodes.
// Only names resolved by the server can become highlighted mentions.
function formattedText(text: string, mentions: Mention[]) {
	const names = mentions
		.map(({ name }) => name)
		.sort((a, b) => b.length - a.length);
	const parts: ReactNode[] = [];
	let cursor = 0;
	for (const match of text.matchAll(
		/\*\*([^*\n]+)\*\*|(?<!\w)_([^_\n]+)_(?!\w)|`([^`\n]+)`|@/gu,
	)) {
		const i = match.index;
		if (i < cursor) continue;
		const [token, bold, italic, code] = match;
		const person =
			token === "@" && names.find((name) => matchesMention(text, i, name));
		if (token === "@" && !person) continue;
		parts.push(text.slice(cursor, i));
		if (person)
			parts.push(
				<span key={i} className="rounded bg-foreground/[0.08] px-1 font-medium">
					@{person}
				</span>,
			);
		else if (bold) parts.push(<strong key={i}>{bold}</strong>);
		else if (italic) parts.push(<em key={i}>{italic}</em>);
		else
			parts.push(
				<code
					key={i}
					className="rounded bg-foreground/[0.07] px-1 font-mono text-[0.92em]"
				>
					{code}
				</code>,
			);
		cursor = i + token.length + (person ? person.length : 0);
	}
	return cursor ? [...parts, text.slice(cursor)] : text;
}

export function PostText({
	linkConcepts,
	body,
	mentions = [],
}: {
	mentions?: Mention[];
	linkConcepts?: boolean;
	body: string;
}) {
	const parts: ReactNode[] = [];
	let cursor = 0;
	for (const { start, end, concept } of conceptSpans(body)) {
		parts.push(formattedText(body.slice(cursor, start), mentions));
		parts.push(
			linkConcepts ? (
				<Link
					key={start}
					to="/ontology"
					search={{ focus: { kind: concept.kind, key: concept.key } }}
					title={concept.kind}
					className="ui-control relative z-10 inline rounded bg-foreground/[0.055] px-1 text-left font-medium hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring"
					aria-label={`Explore ${concept.kind} ${concept.label}`}
				>
					{concept.label}
				</Link>
			) : (
				concept.label
			),
		);
		cursor = end;
	}
	if (!cursor) return formattedText(body, mentions);
	return (
		<>
			{parts}
			{formattedText(body.slice(cursor), mentions)}
		</>
	);
}

export function SourceLink({ source }: { source: KnowledgeSource }) {
	const hydrated = useHydrated();
	const { authoredBy, inChannel, id, threadId, replyTo } = source;
	return (
		<Link
			to="/channels/$channelSlug"
			params={{ channelSlug: inChannel.slug }}
			search={{ post: threadId }}
			hash={replyTo ? `comment-${id}` : undefined}
			className="block min-w-0 rounded-lg p-3 text-sm outline-none hover:bg-foreground/[0.035] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
		>
			<span className="flex min-w-0 items-center gap-2">
				<Avatar
					name={authoredBy.name}
					image={authoredBy.memberId === null ? undefined : authoredBy.image}
					small
				/>
				<span className="min-w-0 flex-1 truncate font-semibold">
					{authoredBy.name}
				</span>
				<time
					className="shrink-0 text-xs text-muted-foreground"
					dateTime={source.createdAt.toISOString()}
				>
					{hydrated
						? source.createdAt.toLocaleDateString(undefined, {
								month: "short",
								day: "numeric",
							})
						: source.createdAt.toISOString().slice(0, 10)}
				</time>
			</span>
			<p className="mt-1.5 line-clamp-3 whitespace-pre-wrap [overflow-wrap:anywhere]">
				<PostText body={source.body} mentions={source.taggedPeople} />
			</p>
			<p className="mt-1 truncate text-xs text-muted-foreground">
				{replyTo ? "Reply in " : ""}#{inChannel.name}
			</p>
		</Link>
	);
}
