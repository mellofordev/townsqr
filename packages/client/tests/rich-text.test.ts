import {
	plainText,
	type RichNode,
	toBody,
	toContent,
} from "@townsqr/contract/rich-text";
import { expect, test } from "vitest";

const jo = { memberId: "m1", name: "Jo Brown" };
const text = (value: string, ...marks: string[]): RichNode => ({
	type: "text",
	text: value,
	...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}),
});
const paragraph = (...content: RichNode[]): RichNode => ({
	type: "paragraph",
	content,
});
const doc = (...content: RichNode[]): RichNode => ({ type: "doc", content });

test("a formatted body parses into blocks and serializes back unchanged", () => {
	const body = [
		"# Launch plan",
		"Ship **today** with _care_, ~~not later~~ and `bun test` @Jo Brown",
		"",
		"- First",
		"  - Nested **bold _both_**",
		"  more on the first",
		"- Second",
		"",
		"3. Third",
		"4. Fourth",
		"   - Deep",
		"> Quoted",
		">",
		"> - in a quote",
		"---",
		"```ts",
		"const a = **b**;",
		"",
		"- not a list",
		"```",
		"See https://example.com/a_b_c. Or [the docs](https://example.com/docs)",
	].join("\n");
	const content = toContent(body, [jo]);
	expect(content.content.map((block) => block.type)).toEqual([
		"heading",
		"paragraph",
		"paragraph",
		"bulletList",
		"paragraph",
		"orderedList",
		"blockquote",
		"horizontalRule",
		"codeBlock",
		"paragraph",
	]);
	expect(content.content[1]?.content).toContainEqual({
		type: "mention",
		attrs: { id: "m1", label: "Jo Brown" },
	});
	expect(content.content[9]?.content?.[1]).toMatchObject({
		text: "https://example.com/a_b_c",
		marks: [{ type: "link", attrs: { href: "https://example.com/a_b_c" } }],
	});
	expect(toBody(content)).toBe(body);
});

test("text typed literally is not mistaken for formatting", () => {
	const lines = [
		"# not a heading",
		"- not a list",
		"1. not a list",
		"> not a quote",
		"---",
		"```",
		"**not bold** _or italic_ `or code` ~~or struck~~",
		"[not](example.com) a link",
		"¯\\_(ツ)_/¯ and C:\\new\\",
		"2*3*4 snake_case_name >_< 5 * 3 * 2",
	];
	const typed = doc(...lines.map((line) => paragraph(text(line))));
	const read = toContent(toBody(typed));
	expect(read.content.map((block) => block.type)).toEqual(
		lines.map(() => "paragraph"),
	);
	expect(plainText(toBody(typed))).toBe(lines.join("\n"));
	expect(toBody(read)).toBe(toBody(typed));
});

test("marks that overlap or sit inside words survive a round trip", () => {
	for (const content of [
		[text("a ", "bold"), text("b", "bold", "italic"), text(" c", "bold")],
		[text("un"), text("believ", "italic"), text("able")],
		[text("x**y", "bold"), text(" and "), text("a_b", "italic")],
		[text("one", "bold"), text("two", "italic")],
		[
			{
				...text("https://example.com"),
				marks: [
					{ type: "link", attrs: { href: "https://example.com" } },
					{ type: "bold" },
				],
			},
		],
	])
		expect(toContent(toBody(doc(paragraph(...content))))).toEqual(
			doc(paragraph(...content)),
		);
	const spaced = doc(paragraph(text("a"), text(" b ", "bold"), text("c")));
	expect(toBody(spaced)).toBe("a **b** c");
	const tagged = doc(
		paragraph({
			type: "mention",
			attrs: { id: "m1", label: "Jo Brown" },
			marks: [{ type: "italic" }],
		}),
	);
	expect(toContent(toBody(tagged), [jo])).toEqual(tagged);
});

test("only web and mail links become links", () => {
	const unsafe = "[click](javascript:alert(1))";
	const literal = "[a](https://example.com)";
	const twice = toBody(toContent(toBody(doc(paragraph(text(literal))))));
	expect(plainText(twice)).toBe(literal);
	expect(toContent(unsafe)).toEqual(doc(paragraph(text(unsafe))));
	expect(
		toBody(
			doc(
				paragraph({
					...text("click"),
					marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }],
				}),
			),
		),
	).toBe("click");
});

test("an unknown @name stays plain text and empty blocks are an empty body", () => {
	expect(toContent("Ping @someone")).toEqual(
		doc(paragraph(text("Ping @someone"))),
	);
	const empty = { type: "listItem", content: [{ type: "paragraph" }] };
	expect(toBody(doc({ type: "bulletList", content: [empty] }))).toBe("");
});

test("previews drop the formatting characters", () => {
	expect(
		plainText("# Plan\n\n- **Ship** [it](https://example.com)\n> ok"),
	).toBe("Plan\nShip it\nok");
});

test("hostile input parses quickly and stops nesting", () => {
	const started = performance.now();
	for (const piece of ["**a ", "~~a ", "*a ", "[", "`", "> ", "\\"])
		toBody(toContent(piece.repeat(20_000 / piece.length)));
	expect(performance.now() - started).toBeLessThan(2000);
	const nested = JSON.stringify(toContent("> ".repeat(500)));
	expect(nested.split("blockquote").length).toBeLessThan(20);
});
