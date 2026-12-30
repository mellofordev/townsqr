import { channelId, postId, workspaceId } from "@townsqr/contract/model";
import {
	type Notification,
	notificationId,
} from "@townsqr/contract/notifications";
import {
	nodeId,
	type OntologyConnections,
	type OntologyNode,
	personId,
	type RelatedNode,
} from "@townsqr/contract/ontology";
import type { Post } from "@townsqr/contract/posts";
import type { Workspace } from "@townsqr/contract/workspace";
import type { Agent } from "../agents";
import kai from "../assets/people/kai.webp";
import leo from "../assets/people/leo.webp";
import maya from "../assets/people/maya.webp";

export const uuid = (n: number) =>
	`0190a000-0000-7000-8000-${n.toString(16).padStart(12, "0")}`;
export const at = (hour: number, minute: number, daysAgo = 0) =>
	new Date(2026, 5, 17 - daysAgo, hour, minute);

export const now = at(9, 52);

const people = {
	maya: { name: "Maya Chen", image: maya.src },
	leo: { name: "Leo Park", image: leo.src },
	kai: { name: "Kai Ellis", image: kai.src },
};
type PersonId = keyof typeof people;

// An agent acts for a person, so the person stays the author. The app has no
// field for this yet: the markers below become a label and a logo in render.tsx.
function author(id: PersonId, agent?: Agent) {
	const { name, image } = people[id];
	return agent
		? { name: `${name}⟦${agent}⟧`, image: `${image}#${agent}` }
		: { name, image };
}

const channel = (name: string, restricted = false) => ({
	id: channelId.parse(name),
	name,
	slug: name,
	restricted,
	icon: null,
});

export const workspace: Workspace = {
	id: workspaceId.parse("northwind"),
	slug: "northwind",
	name: "Northwind",
	role: "owner",
	canManageWorkspace: true,
	inviteCode: "SAMPLE",
	user: {
		id: "maya",
		memberId: "maya",
		name: people.maya.name,
		email: "maya@example.com",
		image: people.maya.image,
		presence: { away: false, status: null },
	},
	channels: [
		channel("general"),
		channel("launch"),
		channel("engineering"),
		channel("design"),
		channel("support"),
		channel("leadership", true),
	],
};

type Author = PersonId | [PersonId, Agent];
const signed = (by: Author) =>
	typeof by === "string" ? author(by) : author(...by);

export function post(
	n: number,
	by: Author,
	where: string,
	createdAt: Date,
	body: string,
	more: Partial<Post> = {},
): Post {
	const { name, image } = signed(by);
	return {
		id: postId.parse(uuid(n)),
		channelId: channelId.parse(where),
		parentId: null,
		body,
		attachments: [],
		mentions: [],
		isAuthor: false,
		canDelete: false,
		authorName: name,
		authorImage: image,
		createdAt,
		reactions: [],
		...more,
	};
}

export const reply = (
	n: number,
	parent: number,
	by: Author,
	where: string,
	createdAt: Date,
	body: string,
) =>
	post(n, by, where, createdAt, body, { parentId: postId.parse(uuid(parent)) });

export const posts = [
	post(
		40,
		["kai", "Claude Code"],
		"engineering",
		at(9, 28),
		"The billing retry bug is fixed. It came from a timeout we changed in March, and the patch is ready for review.\n\n- Failed payments now retry three times\n- The support team can see each attempt",
		{
			reactions: [
				{ emoji: "👏", count: 6, mine: true },
				{ emoji: "🎉", count: 2, mine: false },
			],
		},
	),
	reply(
		41,
		40,
		["leo", "Codex"],
		"engineering",
		at(9, 34),
		"I ran the checkout tests against this patch. All of them pass.",
	),
	reply(
		42,
		40,
		"maya",
		"engineering",
		at(9, 41),
		"Approved. We’re clear for Thursday.",
	),
	post(
		30,
		["leo", "Codex"],
		"support",
		at(9, 5),
		"The weekend’s tickets are sorted into four groups. Two of them need a person, so they’re at the top.",
		{
			attachments: [
				{
					id: "0b6f1c52-3f0e-4a55-9d1b-6a1f0c2b7e11",
					name: "Weekend tickets.csv",
					size: 412_000,
					preview: null,
				},
			],
			reactions: [{ emoji: "👍", count: 8, mine: false }],
		},
	),
	reply(31, 30, "maya", "support", at(9, 12), "I’ll take the first one."),
	post(
		20,
		"maya",
		"launch",
		at(8, 40),
		"We’re moving the launch to Thursday, so billing gets one more day of testing.",
	),
	reply(21, 20, "kai", "launch", at(8, 48), "Works for engineering."),
];

const notify = (
	n: number,
	kind: Notification["kind"],
	by: Author,
	where: string | null,
	createdAt: Date,
	preview: string,
	read = false,
): Notification => ({
	id: notificationId.parse(uuid(n)),
	kind,
	actor: { memberId: typeof by === "string" ? by : by[0], ...signed(by) },
	channelId: where ? channelId.parse(where) : null,
	postId: where ? postId.parse(uuid(n)) : null,
	rootId: null,
	preview,
	createdAt: createdAt.getTime(),
	read,
});

export const notifications = [
	notify(
		95,
		"mention",
		["leo", "Codex"],
		"support",
		at(9, 44),
		"@Maya Chen two customers can’t export their invoices. This needs your decision.",
	),
	notify(
		94,
		"reply",
		["kai", "Claude Code"],
		"launch",
		at(9, 12),
		"The release notes are drafted from this week’s posts. Ready for you to check.",
	),
	notify(
		93,
		"dm",
		"leo",
		null,
		at(8, 57),
		"Can we talk about the pricing page before the review?",
	),
	notify(
		92,
		"post",
		["kai", "Claude Code"],
		"engineering",
		at(18, 20, 1),
		"Search is live for everyone. Results now include files and replies.",
		true,
	),
	notify(
		91,
		"mention",
		"leo",
		"design",
		at(16, 5, 1),
		"@Maya Chen the new onboarding screens are ready for you.",
		true,
	),
];

function node(
	n: number,
	kind: OntologyNode["kind"],
	by: Author,
	where: string,
	createdAt: Date,
	text: string,
): OntologyNode {
	const memberId = typeof by === "string" ? by : by[0];
	return {
		id: nodeId.parse(uuid(n)),
		kind,
		text,
		createdAt,
		postId: postId.parse(uuid(n)),
		threadId: postId.parse(uuid(n)),
		channel: { id: channelId.parse(where), name: where, slug: where },
		attachment: null,
		author: {
			id: personId.parse(uuid(900 + memberId.length)),
			memberId,
			...signed(by),
		},
		mentions: [],
	};
}

const link = (
	relation: RelatedNode["relation"],
	incoming: boolean,
	target: OntologyNode,
): RelatedNode => ({ relation, incoming, node: target });
const center = node(
	200,
	"post",
	"maya",
	"launch",
	at(9, 5),
	"We’re moving the launch to Thursday, so billing gets one more day of testing.",
);

export const focusId = center.id;
export const connections: OntologyConnections = {
	node: center,
	people: [center.author, node(1, "post", "kai", "launch", now, "").author],
	related: [
		link(
			"related",
			false,
			node(
				201,
				"post",
				["kai", "Claude Code"],
				"engineering",
				at(9, 28),
				"The billing retry bug is fixed. It came from a timeout we changed in March.",
			),
		),
		link(
			"reply_to",
			true,
			node(
				202,
				"reply",
				["leo", "Codex"],
				"launch",
				at(9, 12),
				"I’ll let the partners know about the new date.",
			),
		),
		link(
			"attaches",
			false,
			node(203, "artifact", "maya", "launch", at(9, 5), "Launch plan.pdf"),
		),
		link(
			"related",
			false,
			node(204, "town", "kai", "engineering", at(15, 0, 2), "Billing review"),
		),
		link(
			"links_to",
			false,
			node(
				205,
				"post",
				["leo", "Codex"],
				"support",
				at(11, 30, 5),
				"Three customers are waiting for the billing fix.",
			),
		),
		link(
			"related",
			false,
			node(
				206,
				"post",
				"maya",
				"leadership",
				at(10, 0, 8),
				"What has to be true before we launch.",
			),
		),
	],
};
