import type { Mention } from "@townsqr/contract/posts";
import {
	type RichNode,
	textRuns,
	toContent,
} from "@townsqr/contract/rich-text";
import { Fragment, type ReactNode } from "react";
import {
	type CustomEmojiSet,
	emojify,
	useCustomEmoji,
} from "#/components/emoji.tsx";
import { PersonLink } from "#/components/person-card.tsx";
import { cn } from "#/lib/utils.ts";

type Options = { custom: CustomEmojiSet; links: boolean };

function renderInline(node: RichNode, key: string, options: Options) {
	if (node.type === "hardBreak") return <br key={key} />;
	const has = (type: string) => node.marks?.some((mark) => mark.type === type);
	const text = node.text ?? "";
	let content: ReactNode;
	if (node.type === "mention") {
		const label = `@${node.attrs?.label}`;
		content = options.links ? (
			<PersonLink memberId={String(node.attrs?.id)} className="ui-mention">
				{label}
			</PersonLink>
		) : (
			<span className="ui-mention">{label}</span>
		);
	} else if (has("code")) content = <code>{text}</code>;
	else content = emojify(text, options.custom, key);
	if (has("italic")) content = <em>{content}</em>;
	if (has("strike")) content = <s>{content}</s>;
	if (has("bold")) content = <strong>{content}</strong>;
	const href = node.marks?.find((mark) => mark.type === "link")?.attrs?.href;
	if (options.links && typeof href === "string")
		content = (
			<a
				href={href}
				target="_blank"
				rel="noopener noreferrer nofollow"
				className="relative z-10"
			>
				{content}
			</a>
		);
	return <Fragment key={key}>{content}</Fragment>;
}

function renderBlock(node: RichNode, key: string, options: Options): ReactNode {
	const content = node.content ?? [];
	const blocks = () =>
		content.map((child, i) => renderBlock(child, `${key}.${i}`, options));
	const inline = () =>
		content.map((child, i) => renderInline(child, `${key}.${i}`, options));
	switch (node.type) {
		case "bulletList":
			return <ul key={key}>{blocks()}</ul>;
		case "orderedList":
			return (
				<ol key={key} start={Number(node.attrs?.start ?? 1)}>
					{blocks()}
				</ol>
			);
		case "listItem":
			return <li key={key}>{blocks()}</li>;
		case "blockquote":
			return <blockquote key={key}>{blocks()}</blockquote>;
		case "codeBlock":
			return (
				<pre key={key} className="relative z-10">
					<code>{content[0]?.text}</code>
				</pre>
			);
		case "horizontalRule":
			return <hr key={key} />;
		case "heading": {
			const level = Number(node.attrs?.level);
			const Heading = `h${level + 2}` as "h3" | "h4" | "h5";
			return (
				<Heading key={key} data-heading={level}>
					{inline()}
				</Heading>
			);
		}
		default:
			return <p key={key}>{content.length ? inline() : <br />}</p>;
	}
}

// `inline` drops the blocks for snippets that sit inside a line-clamped line.
export function PostText({
	body,
	mentions,
	inline = false,
	className,
}: {
	body: string;
	mentions?: Mention[];
	inline?: boolean;
	className?: string;
}) {
	const custom = useCustomEmoji();
	const doc = toContent(body, mentions);
	if (inline)
		return textRuns(doc).map((run, i) => (
			// biome-ignore lint/suspicious/noArrayIndexKey: runs have no identity
			<Fragment key={i}>
				{i > 0 && "\n"}
				{run.map((node, j) =>
					renderInline(node, `${i}.${j}`, { custom, links: false }),
				)}
			</Fragment>
		));
	return (
		<div className={cn("ui-rich", className)}>
			{doc.content.map((node, i) =>
				renderBlock(node, String(i), { custom, links: true }),
			)}
		</div>
	);
}
