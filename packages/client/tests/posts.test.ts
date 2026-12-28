import type { ChannelId, PostId } from "@townsqr/contract/model";
import type { Post } from "@townsqr/contract/posts";
import { expect, it } from "vitest";
import { conversations } from "../src/posts.ts";

function post(id: string, parentId: string | null = null): Post {
	return {
		id: id as PostId,
		channelId: "channel" as ChannelId,
		parentId: parentId as PostId | null,
		body: id,
		attachments: [],
		mentions: [],
		isAuthor: false,
		canDelete: false,
		authorName: "Ada",
		createdAt: new Date(0),
		reactions: [],
	};
}

it("keeps unchanged threads identical when another post changes", () => {
	const posts = [post("1"), post("2"), post("3", "1"), post("4", "3")];
	const [second, first] = conversations(posts);
	const edited = posts.map((item) =>
		item.id === "4" ? { ...item, body: "edited" } : item,
	);
	const [nextSecond, nextFirst] = conversations(edited);
	expect(nextSecond).toBe(second);
	expect(nextFirst).not.toBe(first);
	expect(nextFirst?.replies[0]?.replies[0]?.body).toBe("edited");
});

it("rebuilds a thread when a reply arrives or leaves", () => {
	const root = post("1");
	const reply = post("2", "1");
	expect(conversations([root])[0]?.commentCount).toBe(0);
	expect(conversations([root, reply])[0]?.commentCount).toBe(1);
	expect(conversations([root])[0]?.commentCount).toBe(0);
});
