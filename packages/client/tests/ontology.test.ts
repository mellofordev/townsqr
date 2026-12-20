import { channelId, postId } from "@townsqr/contract/model";
import {
	nodeId,
	type OntologyNode,
	personId,
} from "@townsqr/contract/ontology";
import { expect, test } from "vitest";
import { neighborhoodEdges, relationLabel } from "../src/ontology.ts";

function item(n: number): OntologyNode {
	const id = `0190a000-0000-7000-8000-00000000000${n}`;
	return {
		id: nodeId.parse(id),
		kind: "post",
		text: `message ${n}`,
		createdAt: new Date(),
		status: null,
		postId: postId.parse(id),
		threadId: postId.parse(id),
		channel: {
			id: channelId.parse("general"),
			name: "General",
			slug: "general",
		},
		attachment: null,
		author: {
			id: personId.parse("0190a000-0000-4000-8000-000000000000"),
			memberId: "m",
			name: "Sam",
		},
		mentions: [],
	};
}

test("each neighbor gets one edge with the most meaningful relation and its direction", () => {
	const [center, reply, other] = [item(1), item(2), item(3)];
	const edges = neighborhoodEdges({
		node: center,
		neighbors: [reply, other],
		links: [
			{
				from: reply.id,
				to: center.id,
				type: "reply_to",
				origin: "structural",
				confidence: 1,
			},
			{
				from: reply.id,
				to: center.id,
				type: "answers",
				origin: "derived",
				confidence: 0.9,
			},
			{
				from: center.id,
				to: other.id,
				type: "similar",
				origin: "derived",
				confidence: 0.8,
			},
			{
				from: center.id,
				to: item(4).id,
				type: "links_to",
				origin: "structural",
				confidence: 1,
			},
		],
	});
	expect(edges.map((e) => [e.node.id, e.type, e.incoming, e.derived])).toEqual([
		[reply.id, "answers", true, true],
		[other.id, "similar", false, true],
	]);
	expect(relationLabel("answers", true)).toBe("answered by");
	expect(relationLabel("supersedes", false)).toBe("supersedes");
});
