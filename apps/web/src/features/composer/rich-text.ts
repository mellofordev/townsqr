import type { JSONContent } from "@tiptap/core";
import { type Mention, matchesMention } from "@townsqr/contract/posts";

// Bodies keep the plain-text shortcuts PostText renders, so the server,
// notifications and search see the same text the editor shows formatted.
function inline(nodes: JSONContent[] = []) {
	return nodes
		.map((node) => {
			if (node.type === "mention") return `@${node.attrs?.label ?? ""}`;
			if (node.type === "hardBreak") return "\n";
			const text = node.text ?? "";
			const marks = new Set(node.marks?.map((mark) => mark.type));
			if (marks.has("code")) return `\`${text}\``;
			let formatted = text;
			if (marks.has("italic")) formatted = `_${formatted}_`;
			if (marks.has("bold")) formatted = `**${formatted}**`;
			return formatted;
		})
		.join("");
}

export function toBody(doc: JSONContent) {
	return (doc.content ?? []).map((block) => inline(block.content)).join("\n");
}

function parseLine(line: string, people: Mention[]) {
	const names = [...people].sort((a, b) => b.name.length - a.name.length);
	const nodes: JSONContent[] = [];
	const text = (value: string, mark?: string) => {
		if (value)
			nodes.push({
				type: "text",
				text: value,
				...(mark ? { marks: [{ type: mark }] } : {}),
			});
	};
	let cursor = 0;
	for (const match of line.matchAll(
		/\*\*([^*\n]+)\*\*|(?<!\w)_([^_\n]+)_(?!\w)|`([^`\n]+)`|@/gu,
	)) {
		const at = match.index;
		if (at < cursor) continue;
		const [token, bold, italic, code] = match;
		const person =
			token === "@" && names.find(({ name }) => matchesMention(line, at, name));
		if (token === "@" && !person) continue;
		text(line.slice(cursor, at));
		if (person)
			nodes.push({
				type: "mention",
				attrs: { id: person.memberId, label: person.name },
			});
		else if (bold) text(bold, "bold");
		else if (italic) text(italic, "italic");
		else text(code ?? "", "code");
		cursor = at + token.length + (person ? person.name.length : 0);
	}
	text(line.slice(cursor));
	return nodes;
}

export function toContent(body: string, people: Mention[]): JSONContent {
	return {
		type: "doc",
		content: body.split("\n").map((line) => {
			const content = parseLine(line, people);
			return content.length
				? { type: "paragraph", content }
				: { type: "paragraph" };
		}),
	};
}
