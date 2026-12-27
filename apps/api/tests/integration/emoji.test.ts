import { expect, test } from "vitest";
import { serveCustomEmoji } from "#/modules/emoji/media.ts";
import {
	api,
	client,
	env,
	itemAt,
	login,
	request,
	setup,
	summary,
} from "./fixtures.ts";

const png = Uint8Array.from(
	Buffer.from(
		"iVBORw0KGgoAAAANSUhEUgAAAIAAAACAAQAAAADrRVxmAAAAGUlEQVR42mNgGAWjYBSMglEwCkbBKKAvAAAIgAABw1fMHQAAAABJRU5ErkJggg==",
		"base64",
	),
);

test("members add custom emoji, use them in reactions and channel icons, and only owners or admins remove others", async () => {
	const owner = await login("owner");
	await setup("Studio");
	const studio = await summary();
	expect.assert(studio?.inviteCode);
	const organizationId = studio.id;
	const channelId = itemAt(studio.channels).id;
	const add = (name: string, bytes: Uint8Array<ArrayBuffer> = png) =>
		api.emoji.add({
			organizationId,
			name,
			image: new File([bytes], "emoji.png", { type: "image/png" }),
		});
	const stored = async () =>
		(await env.ATTACHMENTS?.list({ prefix: `${organizationId}/emoji/` }))
			?.objects ?? [];
	const serve = (id: string) =>
		serveCustomEmoji(
			request(`/api/emoji?workspace=${organizationId}&id=${id}`),
		);

	await expect(add("x")).rejects.toThrow();
	await expect(add("ok", new TextEncoder().encode("<svg/>"))).rejects.toThrow();
	expect(await stored()).toHaveLength(0);

	const party = await add(" Party_Parrot ");
	expect(party).toMatchObject({ name: "party_parrot", canRemove: true });
	await expect(add("party_parrot")).rejects.toMatchObject({ status: 409 });
	expect(await stored()).toHaveLength(1);
	expect((await serve(party.id)).headers.get("content-type")).toBe("image/png");

	await api.channels.setIcon({
		organizationId,
		channelId,
		icon: { kind: "custom", id: party.id },
	});
	await expect(
		api.channels.setIcon({
			organizationId,
			channelId,
			icon: { kind: "custom", id: crypto.randomUUID() },
		}),
	).rejects.toMatchObject({ status: 404 });

	const postId = await api.posts.create({
		organizationId,
		target: { kind: "channel", channelId },
		body: "Shipped :party_parrot:",
	});
	const react = (emoji: string) =>
		api.posts.react({ organizationId, postId, emoji, active: true });
	await react(":party_parrot:");
	await react("🚀");
	await react("👍🏽");
	await expect(react(":missing:")).rejects.toMatchObject({ status: 404 });
	await expect(react("hello")).rejects.toThrow();
	const feed = await api.posts.feed({
		organizationId,
		channelId,
		before: null,
	});
	expect(
		itemAt(feed.posts)
			.reactions.map((r) => r.emoji)
			.sort(),
	).toEqual([":party_parrot:", "👍🏽", "🚀"].sort());

	await login("bob");
	await api.workspaces.join({ inviteCode: studio.inviteCode });
	expect(await api.emoji.list({ organizationId })).toEqual([
		{ id: party.id, name: "party_parrot", canRemove: false },
	]);
	await expect(
		api.emoji.remove({ organizationId, emojiId: party.id }),
	).rejects.toMatchObject({ status: 403 });
	const wave = await add("wave");
	await api.emoji.remove({ organizationId, emojiId: wave.id });

	await login("stranger");
	await setup("Elsewhere");
	expect((await serve(party.id)).status).toBe(404);
	await expect(api.emoji.list({ organizationId })).rejects.toMatchObject({
		status: 404,
	});

	client.cookie = owner;
	await api.emoji.remove({ organizationId, emojiId: party.id });
	expect(await api.emoji.list({ organizationId })).toEqual([]);
	expect(await stored()).toHaveLength(0);
	expect((await serve(party.id)).status).toBe(404);
	const channel = (await summary())?.channels.find((c) => c.id === channelId);
	expect(channel?.icon).toBeNull();
});
