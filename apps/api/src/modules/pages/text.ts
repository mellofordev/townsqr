import { refOf } from "@townsqr/contract/agent-tools";

const citation = /\[post ([0-9a-f]{16})\]/g;

export const citedRefs = (text: string) => [
	...new Set([...text.matchAll(citation)].map((match) => match[1] ?? "")),
];

// Headings and the list of links carry no claims of their own.
const isPlain = (line: string) =>
	!line.trim() ||
	/^\s*(#|links:)/i.test(line) ||
	/^\s*[-*_]{3,}\s*$/.test(line);

export const uncitedLines = (body: string) =>
	body.split("\n").filter((line) => !isPlain(line) && !citedRefs(line).length);

// Each line stands on the messages it cites. Without one of them, the line
// goes. Null means that nothing is left.
export function keepCited(
	body: string,
	sources: ReadonlyMap<string, { edited: boolean }>,
) {
	const lines = body.split("\n").flatMap((line) => {
		const refs = citedRefs(line);
		if (!refs.every((ref) => sources.has(ref))) return [];
		const edited = refs.some((ref) => sources.get(ref)?.edited);
		return [edited ? `${line} (outdated: that message was edited)` : line];
	});
	return lines.some((line) => citedRefs(line).length) ? lines.join("\n") : null;
}

export function withoutPosts(body: string, postIds: readonly string[]) {
	const gone = new Set(postIds.map(refOf));
	const kept = body
		.split("\n")
		.filter((line) => !citedRefs(line).some((ref) => gone.has(ref)));
	return kept.some((line) => citedRefs(line).length) ? kept.join("\n") : null;
}

// Agents cite messages for each other. People read the reply without them.
export const withoutRefs = (reply: string) =>
	reply.replace(/[ \t]*[[(]?\bpost [0-9a-f]{16}\b[\])]?/g, "").trim();

const fillers = new Set(
	"a an and are as at be by can did do does for from had has have how i in is it its me my of on or our should so that the their them then there they this to us was we were what when where which who why will with would you your".split(
		" ",
	),
);

// Quoting each word keeps the caller's text out of the search syntax.
export function searchTerms(query: string) {
	const words = [
		...new Set(query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []),
	].filter((word) => !fillers.has(word));
	return words.slice(0, 12).map((word) => `"${word}"`);
}
