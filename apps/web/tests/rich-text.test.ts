import { expect, test } from "vitest";
import { toBody, toContent } from "#/features/composer/rich-text.ts";

test("formatted drafts round-trip through the stored body", () => {
	const person = { memberId: "m1", name: "Jo Brown" };
	const body =
		"Ship **today** with _care_\nRun `bun test` @Jo Brown please\n\nThanks";
	const doc = toContent(body, [person]);
	expect(doc.content?.[1]?.content).toContainEqual({
		type: "mention",
		attrs: { id: "m1", label: "Jo Brown" },
	});
	expect(toBody(doc)).toBe(body);
});

test("an unknown @name stays plain text", () => {
	const doc = toContent("Ping @someone", []);
	expect(doc.content?.[0]?.content).toEqual([
		{ type: "text", text: "Ping @someone" },
	]);
});
