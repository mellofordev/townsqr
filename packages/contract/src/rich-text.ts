import { type Mention, matchesMention } from "./posts.ts";

// Post bodies are stored as text with Markdown shortcuts, one block per line.
// This is the only parser for them: the editor, the feed and previews share it.
export type RichMark = { type: string; attrs?: Record<string, unknown> };
export type RichNode = {
	type?: string;
	text?: string;
	attrs?: Record<string, unknown>;
	marks?: RichMark[];
	content?: RichNode[];
};
export type EmojiSource = (name: string) => { id: string; src: string } | null;

type Source = { people: Mention[]; emoji: EmojiSource };

const inlinePattern = new RegExp(
	[
		"\\\\(?<escaped>[\\\\`*_~[\\]#>.+-])",
		"`(?<code>[^`\\n]+)`",
		String.raw`\[(?<label>(?:\\.|[^[\]\\\n])+)\]\((?<href>(?:https?:\/\/|mailto:)[^\s()]+)\)`,
		String.raw`(?<url>https?:\/\/[^\s<>]+)`,
		String.raw`(?<open>\*\*|~~)(?!\s)`,
		String.raw`(?<!\w)_(?!\s)(?<italic>(?:\\.|[^_\\\n])+)(?<!\s)_(?!\w)`,
		String.raw`(?<!\*)\*(?![\s*])(?<slanted>(?:\\.|[^*\\\n])+)(?<!\s)\*(?!\*)`,
		":(?<emoji>[a-z0-9_-]{2,32}):",
		"(?<at>@)",
	].join("|"),
	"gu",
);

const spans = {
	"**": {
		type: "bold",
		closer: /(?<![\s\\])\*\*(?!\*)/gu,
		span: /\*\*((?:\\.|[^\\\n])+?)(?<!\s)\*\*(?!\*)/uy,
	},
	"~~": {
		type: "strike",
		closer: /(?<![\s\\])~~/gu,
		span: /~~((?:\\.|[^\\\n])+?)(?<!\s)~~/uy,
	},
};
type SpanOpener = keyof typeof spans;

// Looking for a closer only where one exists keeps parsing linear in the
// length of the text, however many unmatched openers it has.
function spanFinder(text: string) {
	const last = new Map<SpanOpener, number>();
	return (open: SpanOpener, at: number) => {
		const { closer, span, type } = spans[open];
		let end = last.get(open);
		if (end === undefined) {
			end = -1;
			for (const match of text.matchAll(closer)) end = match.index;
			last.set(open, end);
		}
		if (end <= at + open.length) return null;
		span.lastIndex = at;
		const match = span.exec(text);
		return match?.[1]
			? { type, content: match[1], length: match[0].length }
			: null;
	};
}

const maxDepth = 12;

const heading = /^(#{1,3}) (.*)$/u;
const quote = /^>(?: (.*))?$/u;
const fence = /^(`{3,})([\w+-]*)$/u;
const listStart = /^(?:[-*+]|\d{1,9}\.) /u;
const bullet = /^[-*+](?: (.*))?$/u;
const ordered = /^\d{1,9}\.(?: (.*))?$/u;

function bareUrl(match: string) {
	const url = match.replace(/[.,;:!?'"\]}*_~]+$/u, "");
	return url.endsWith(")") && !url.includes("(")
		? url.replace(/[).,;:!?'"\]}*_~]+$/u, "")
		: url;
}

function parseInline(
	text: string,
	source: Source,
	marks: RichMark[] = [],
): RichNode[] {
	const nodes: RichNode[] = [];
	let literal = "";
	const marked = (extra: RichMark[]) => (extra.length ? { marks: extra } : {});
	const flush = () => {
		if (literal) nodes.push({ type: "text", text: literal, ...marked(marks) });
		literal = "";
	};
	const linked = marks.some((mark) => mark.type === "link");
	const nested = (content: string, mark: RichMark) => {
		flush();
		nodes.push(...parseInline(content, source, [...marks, mark]));
	};
	const pattern = new RegExp(inlinePattern);
	const findSpan = spanFinder(text);
	let cursor = 0;
	for (
		let match = pattern.exec(text);
		match?.groups;
		match = pattern.exec(text)
	) {
		const { escaped, code, label, href, url, open, emoji } = match.groups;
		const italic = match.groups.italic ?? match.groups.slanted;
		const at = match.index;
		let end = at + match[0].length;
		literal += text.slice(cursor, at);
		if (escaped) literal += escaped;
		else if (code) {
			flush();
			nodes.push({ type: "text", text: code, marks: [{ type: "code" }] });
		} else if (label && href) {
			if (linked) literal += match[0];
			else nested(label, { type: "link", attrs: { href } });
		} else if (url) {
			const target = bareUrl(url);
			end = at + target.length;
			if (linked) literal += target;
			else {
				flush();
				nodes.push({
					type: "text",
					text: target,
					marks: [...marks, { type: "link", attrs: { href: target } }],
				});
			}
		} else if (open) {
			const span = findSpan(open as SpanOpener, at);
			if (span) {
				end = at + span.length;
				nested(span.content, { type: span.type });
			} else literal += open;
		} else if (italic) nested(italic, { type: "italic" });
		else if (emoji) {
			const custom = source.emoji(emoji);
			if (custom) {
				flush();
				nodes.push({
					type: "customEmoji",
					attrs: { ...custom, name: emoji },
					...marked(marks),
				});
			} else {
				// The closing colon can open the next shortcode.
				end = at + 1;
				literal += ":";
			}
		} else {
			const person = source.people.find(({ name }) =>
				matchesMention(text, at, name),
			);
			if (person) {
				flush();
				end = at + 1 + person.name.length;
				nodes.push({
					type: "mention",
					attrs: { id: person.memberId, label: person.name },
					...marked(marks),
				});
			} else literal += "@";
		}
		cursor = end;
		pattern.lastIndex = end;
	}
	literal += text.slice(cursor);
	flush();
	return nodes;
}

function textBlock(
	type: string,
	text: string,
	source: Source,
	attrs?: Record<string, unknown>,
): RichNode {
	const content = parseInline(text, source);
	return {
		type,
		...(attrs ? { attrs } : {}),
		...(content.length ? { content } : {}),
	};
}

function indentOf(line: string) {
	return line.length - line.trimStart().length;
}

function parseBlocks(lines: string[], source: Source, depth = 0): RichNode[] {
	if (depth > maxDepth)
		return lines.map((line) => textBlock("paragraph", line, source));
	const blocks: RichNode[] = [];
	let i = 0;
	while (i < lines.length) {
		const line = lines[i] ?? "";
		const [, ticks, language] = fence.exec(line) ?? [];
		const close = ticks ? lines.indexOf(ticks, i + 1) : -1;
		if (close !== -1) {
			const text = lines.slice(i + 1, close).join("\n");
			blocks.push({
				type: "codeBlock",
				attrs: { language: language || null },
				...(text ? { content: [{ type: "text", text }] } : {}),
			});
			i = close + 1;
			continue;
		}
		const [, hashes, title] = heading.exec(line) ?? [];
		if (hashes) {
			blocks.push(
				textBlock("heading", title ?? "", source, { level: hashes.length }),
			);
			i++;
			continue;
		}
		if (line === "---") {
			blocks.push({ type: "horizontalRule" });
			i++;
			continue;
		}
		if (quote.test(line)) {
			const inner: string[] = [];
			for (; i < lines.length; i++) {
				const quoted = quote.exec(lines[i] ?? "");
				if (!quoted) break;
				inner.push(quoted[1] ?? "");
			}
			blocks.push({
				type: "blockquote",
				content: parseBlocks(inner, source, depth + 1),
			});
			continue;
		}
		if (listStart.test(line)) {
			const marker = bullet.test(line) ? bullet : ordered;
			const start = Number.parseInt(line, 10);
			const items: RichNode[] = [];
			while (i < lines.length) {
				const item = marker.exec(lines[i] ?? "");
				if (!item) break;
				i++;
				const nested: string[] = [];
				for (; i < lines.length; i++) {
					const next = (lines[i] ?? "").replace(/^\t+/u, (tabs) =>
						"  ".repeat(tabs.length),
					);
					if (indentOf(next) < 2) break;
					nested.push(next);
				}
				const indent = Math.min(
					...nested.filter((next) => next.trim()).map(indentOf),
				);
				items.push({
					type: "listItem",
					content: [
						textBlock("paragraph", item[1] ?? "", source),
						...parseBlocks(
							nested.map((next) => next.slice(indent)),
							source,
							depth + 1,
						),
					],
				});
			}
			blocks.push(
				marker === bullet
					? { type: "bulletList", content: items }
					: { type: "orderedList", attrs: { start }, content: items },
			);
			continue;
		}
		blocks.push(textBlock("paragraph", line, source));
		i++;
	}
	return blocks;
}

export function toContent(
	body: string,
	people: Mention[] = [],
	emoji: EmojiSource = () => null,
) {
	const longestFirst = [...people].sort(
		(a, b) => b.name.length - a.name.length,
	);
	return {
		type: "doc",
		content: parseBlocks(body.split("\n"), { people: longestFirst, emoji }),
	};
}

// Text that would read as formatting gets a backslash, so what someone typed
// literally comes back literally.
function escapeText(text: string, inMark: boolean, inLink: boolean) {
	const pattern = new RegExp(inlinePattern);
	const findSpan = spanFinder(text);
	const plain = (part: string) => {
		const marked = inMark ? part.replace(/[*_~]/gu, "\\$&") : part;
		return marked.replace(inLink ? /[[\]]/gu : /\](?=\()/gu, "\\$&");
	};
	let out = "";
	let cursor = 0;
	for (
		let match = pattern.exec(text);
		match?.groups;
		match = pattern.exec(text)
	) {
		const { url, emoji, at, open } = match.groups;
		out += plain(text.slice(cursor, match.index));
		if (open && !findSpan(open as SpanOpener, match.index)) {
			out += plain(open);
			cursor = pattern.lastIndex;
			continue;
		}
		const literal = url ? bareUrl(url) : (emoji && match[0]) || at;
		out += literal ?? `\\${text[match.index]}`;
		cursor = match.index + (literal?.length ?? 1);
		pattern.lastIndex = cursor;
	}
	const tail = text.slice(cursor);
	return out + (tail.endsWith("\\") ? `${plain(tail)}\\` : plain(tail));
}

function leaf(node: RichNode, inLink: boolean) {
	if (node.type === "mention") return `@${node.attrs?.label ?? ""}`;
	if (node.type === "customEmoji") return `:${node.attrs?.name ?? ""}:`;
	if (node.type === "hardBreak") return "\n";
	const text = node.text ?? "";
	const marks = node.marks?.map((mark) => mark.type) ?? [];
	return marks.includes("code") && text && !text.includes("`")
		? `\`${text}\``
		: escapeText(
				text,
				marks.some((mark) => mark !== "link" && mark !== "code"),
				inLink,
			);
}

function wrap(text: string, open: string, close = open) {
	return text
		.split("\n")
		.map((line) => {
			const inner = line.trim();
			if (!inner) return line;
			const start = line.indexOf(inner);
			return `${line.slice(0, start)}${open}${inner}${close}${line.slice(start + inner.length)}`;
		})
		.join("\n");
}

const markOrder = ["link", "bold", "strike", "italic"] as const;

function hrefOf(node: RichNode) {
	const href = node.marks?.find((mark) => mark.type === "link")?.attrs?.href;
	return typeof href === "string" && /^(?:https?:\/\/|mailto:)/iu.test(href)
		? href.replace(/[\s()]/gu, encodeURIComponent)
		: null;
}

function serializeInline(
	nodes: RichNode[],
	[mark, ...rest]: readonly (typeof markOrder)[number][] = markOrder,
	inLink = false,
): string {
	if (!mark) return nodes.map((node) => leaf(node, inLink)).join("");
	const keyOf = (node: RichNode) =>
		mark === "link"
			? hrefOf(node)
			: (node.marks?.some((item) => item.type === mark) ?? false) || null;
	let out = "";
	let i = 0;
	while (i < nodes.length) {
		const key = keyOf(nodes[i] ?? {});
		let end = i + 1;
		while (end < nodes.length && keyOf(nodes[end] ?? {}) === key) end++;
		const group = nodes.slice(i, end);
		const text = serializeInline(
			group,
			rest,
			inLink || typeof key === "string",
		);
		if (key === null) out += text;
		else if (mark === "link") {
			const label = group.map((node) => node.text ?? "").join("");
			out +=
				label === key &&
				bareUrl(label) === label &&
				group.every((node) => node.marks?.length === 1)
					? label
					: wrap(text, "[", `](${key})`);
		} else if (mark === "bold") out += wrap(text, "**");
		else if (mark === "strike") out += wrap(text, "~~");
		else {
			const inWord = /\w$/u.test(out) || /^\w/u.test(nodes[end]?.text ?? "");
			const star =
				inWord ||
				text.includes("_") ||
				group.some((node) => node.type === "mention");
			out += wrap(text, star ? "*" : "_");
		}
		i = end;
	}
	return out;
}

function escapeLine(line: string) {
	if (/^(?:#{1,3} |[-*+](?: |$)|>(?: |$)|---$|`{3})/u.test(line))
		return `\\${line}`;
	return line.replace(/^(\d{1,9})\.(?= |$)/u, "$1\\.");
}

function serializeBlock(node: RichNode): string[] {
	const content = node.content ?? [];
	switch (node.type) {
		case "heading":
			return [
				`${"#".repeat(Number(node.attrs?.level ?? 1))} ${serializeInline(content).replace(/\n/gu, " ")}`,
			];
		case "codeBlock": {
			const lines = content
				.map((child) => child.text ?? "")
				.join("")
				.split("\n");
			let ticks = "```";
			while (lines.includes(ticks)) ticks += "`";
			return [`${ticks}${node.attrs?.language ?? ""}`, ...lines, ticks];
		}
		case "blockquote":
			return content
				.flatMap(serializeBlock)
				.map((line) => (line ? `> ${line}` : ">"));
		case "bulletList":
		case "orderedList": {
			const start = Number(node.attrs?.start ?? 1);
			return content.flatMap((item, index) => {
				const marker = node.type === "bulletList" ? "- " : `${start + index}. `;
				const [first = "", ...others] = (item.content ?? []).flatMap(
					serializeBlock,
				);
				return [
					marker + first,
					...others.map((line) => " ".repeat(marker.length) + line),
				];
			});
		}
		case "horizontalRule":
			return ["---"];
		default:
			return serializeInline(content).split("\n").map(escapeLine);
	}
}

function hasContent(node: RichNode): boolean {
	return (
		!!node.text?.trim() ||
		node.type === "mention" ||
		node.type === "customEmoji" ||
		node.type === "horizontalRule" ||
		(node.content?.some(hasContent) ?? false)
	);
}

export function toBody(doc: RichNode) {
	return hasContent(doc)
		? (doc.content ?? []).flatMap(serializeBlock).join("\n")
		: "";
}

const inlineTypes = new Set(["text", "mention", "customEmoji", "hardBreak"]);

// The runs of text in document order, without their blocks.
export function textRuns(node: RichNode): RichNode[][] {
	const children = node.content ?? [];
	return children.some((child) => inlineTypes.has(child.type ?? ""))
		? [children]
		: children.flatMap(textRuns);
}

export function plainText(body: string) {
	return textRuns(toContent(body))
		.map((nodes) => nodes.map((node) => node.text ?? "").join(""))
		.join("\n")
		.trim();
}
