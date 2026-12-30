import { getImage } from "astro:assets";
import { conversations } from "@townsqr/client/posts";
import type { Contact, DirectHistory } from "@townsqr/contract/direct-messages";
import type { FileSource } from "@townsqr/contract/files";
import { messageId } from "@townsqr/contract/model";
import type { Post } from "@townsqr/contract/posts";
import { MessageRows } from "../../../web/src/features/dm/message-rows";
import { PostDetail } from "../../../web/src/features/feed/thread";
import { FileGallery } from "../../../web/src/features/files/file-gallery";
import {
	type Call,
	CallContext,
} from "../../../web/src/features/town/use-call";
import meeting from "../assets/paintings/gathering.webp";
import field from "../assets/paintings/slope.webp";
import { at, post, posts, reply, uuid, workspace } from "./data";
import { view } from "./render";

const idle = { channel: null, postId: null, peers: [] } as unknown as Call;

function discussion(posts: Post[], id: string) {
	const [entry] = conversations(posts);
	if (!entry) throw new Error("The sample post is missing.");
	return view(
		<CallContext value={idle}>
			<PostDetail
				entry={entry}
				source={workspace.channels.find((item) => item.id === entry.channelId)}
				thread={{ workspace, onReply: () => {}, composer: () => null }}
			/>
		</CallContext>,
		id,
	);
}

export const sorted = () =>
	discussion(
		posts.filter((item) => item.channelId === "support"),
		"sorted",
	);

export const update = () =>
	discussion(
		[
			post(
				60,
				"maya",
				"launch",
				at(8, 40),
				"We’re moving the launch to Thursday, so billing gets one more day of testing.\n\n- Kai signs off the billing tests\n- Leo tells the partners\n- I update the launch page",
				{
					reactions: [
						{ emoji: "👍", count: 8, mine: true },
						{ emoji: "👏", count: 3, mine: false },
					],
				},
			),
			reply(61, 60, "kai", "launch", at(8, 48), "Works for engineering."),
			reply(62, 60, "leo", "launch", at(8, 52), "Partners know."),
		],
		"update",
	);

// The call timer reads the real clock, so the build gives it a sample time.
export async function town() {
	const html = await discussion(
		[
			post(
				70,
				"leo",
				"design",
				at(9, 40),
				"Quick review of the new onboarding?",
				{ town: { status: "live", count: 4 } },
			),
			reply(71, 70, "kai", "design", at(9, 43), "Joining in two minutes."),
			reply(72, 70, "maya", "design", at(9, 45), "I’m in. Sharing my screen."),
		],
		"town",
	);
	return html.replace(/(<time[^>]*dateTime="PT)[^<]*/i, '$1744S">12:24');
}

export function messages() {
	const person: Contact = {
		memberId: "leo",
		name: "Leo Park",
		image: post(1, "leo", "general", at(9, 0), "").authorImage,
		status: null,
		latest: null,
	};
	const rows: [boolean, number, string][] = [
		[false, 31, "Can we talk about the pricing page before the review?"],
		[true, 33, "Yes, now works."],
		[true, 33, "I think it needs one plan fewer."],
		[false, 36, "Agreed. I’ll bring a version without it."],
	];
	const history: DirectHistory["messages"] = rows.map(
		([mine, minute, body], index) => ({
			id: messageId.parse(uuid(300 + index)),
			mine,
			body,
			createdAt: at(9, minute),
		}),
	);
	return view(<MessageRows messages={history} person={person} />, "messages");
}

export async function files() {
	const shared = [
		{
			name: "Onboarding.png",
			where: "design",
			preview: "image/png",
			image: field,
		},
		{ name: "Launch plan.pdf", where: "launch", preview: null, image: null },
		{
			name: "Team day.jpg",
			where: "general",
			preview: "image/jpeg",
			image: meeting,
		},
	] as const;
	const sources: FileSource[] = shared.map(
		({ name, where, preview }, index) => {
			const origin = post(400 + index, "maya", where, at(9, index), "");
			return {
				id: origin.id,
				threadId: origin.id,
				replyTo: null,
				attachments: [{ id: uuid(500 + index), name, size: 412_000, preview }],
				createdAt: origin.createdAt,
				inChannel: { id: origin.channelId, name: where, slug: where },
				authoredBy: { memberId: "maya", name: "Maya Chen" },
			};
		},
	);
	let html = await view(
		<FileGallery workspace={workspace} sources={sources} />,
		"files",
	);
	for (const [index, { image }] of shared.entries()) {
		if (!image) continue;
		const { src } = await getImage({ src: image, width: 480 });
		html = html.replace(
			new RegExp(`src="/api/attachments[^"]*${uuid(500 + index)}"`),
			`src="${src}"`,
		);
	}
	return html;
}
