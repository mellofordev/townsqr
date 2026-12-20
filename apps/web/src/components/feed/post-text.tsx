import { type Mention, matchesMention } from "@townsqr/contract/posts";
import type { ReactNode } from "react";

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
	body,
	mentions = [],
}: {
	mentions?: Mention[];
	body: string;
}) {
	return formattedText(body, mentions);
}
