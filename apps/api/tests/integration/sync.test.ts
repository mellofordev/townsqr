import { expect, test, vi } from "vitest";
import {
	api,
	client,
	enableRoom,
	login,
	setup,
	summary,
	watchWorkspace,
} from "./fixtures.ts";

test("a workspace socket catches up from its position and only sees what its member can read", async () => {
	await enableRoom();
	const owner = await login("sync-owner");
	const { organizationId } = await setup("Sync");
	await api.channels.create({ organizationId, name: "Private" });
	const team = await summary();
	expect.assert(team?.inviteCode);
	const [general, hidden] = team.channels;
	expect.assert(general && hidden);
	await api.channels.updateAccess({
		organizationId,
		channelId: hidden.id,
		restricted: true,
	});
	const guest = await login("sync-guest");
	await api.workspaces.join({ inviteCode: team.inviteCode });
	const post = (cookie: string, channelId = general.id, body = "hello") => {
		client.cookie = cookie;
		return api.posts.create({
			organizationId,
			target: { kind: "channel", channelId },
			body,
		});
	};

	const first = await watchWorkspace(guest, organizationId);
	expect(first.answer.type).toBe("reset");
	const seen = await post(owner);
	await vi.waitFor(() => expect(first.changes()).toHaveLength(1));
	await vi.waitFor(() => expect(first.analyzed()).toBe(true));
	expect(first.changes()).toMatchObject([
		{
			kind: "post.created",
			post: { id: seen, canDelete: false, authorName: "sync-owner" },
		},
	]);
	const position = first.seq();
	first.ws.close();

	const missed = await post(owner, general.id, "while away");
	await post(owner, hidden.id, "private");
	await api.posts.react({
		organizationId,
		postId: missed,
		emoji: "🎉",
		active: true,
	});
	const own = await post(guest, general.id, "mine");

	const back = await watchWorkspace(guest, organizationId, { since: position });
	expect.assert(back.answer.type === "changes");
	const caught = back.answer.changes
		.map(({ change }) => change)
		.filter((change) => change.kind !== "ontology.changed");
	expect(caught).toMatchObject([
		{ kind: "post.created", post: { id: missed, canDelete: false } },
		{ kind: "reaction.changed", postId: missed, count: 1 },
		{
			kind: "post.created",
			post: { id: own, isAuthor: true, canDelete: true },
		},
	]);
	expect(caught[1]).not.toHaveProperty("mine");
	expect(back.answer.seq).toBe(back.answer.changes.at(-1)?.seq);

	const manager = await watchWorkspace(owner, organizationId, {
		since: position,
	});
	expect.assert(manager.answer.type === "changes");
	expect(manager.answer.changes.map(({ change }) => change)).toContainEqual(
		expect.objectContaining({
			kind: "post.created",
			post: expect.objectContaining({
				id: own,
				isAuthor: false,
				canDelete: true,
			}),
		}),
	);

	const ahead = await watchWorkspace(guest, organizationId, {
		since: back.answer.seq + 100,
	});
	expect(ahead.answer).toEqual({ type: "reset", seq: back.answer.seq });

	back.send({ type: "subscribe", channelId: hidden.id });
	back.send({ type: "subscribe", channelId: general.id });
	await vi.waitFor(() =>
		expect(back.events.filter((event) => event.type === "town")).toEqual([
			expect.objectContaining({ channelId: hidden.id, postId: null }),
			expect.objectContaining({ channelId: general.id, postId: null }),
		]),
	);
	expect(back.closed).not.toHaveBeenCalled();
	back.send({ type: "start" });
	await vi.waitFor(() => expect(back.closed).toHaveBeenCalledWith(1008));

	client.cookie = owner;
	const guestMember = (
		await api.members.access({ organizationId })
	).members.find((member) => member.role === "member");
	expect.assert(guestMember);
	await api.members.remove({ organizationId, memberId: guestMember.id });
	await vi.waitFor(() => expect(ahead.closed).toHaveBeenCalledWith(4003));
	expect(ahead.events).toContainEqual({ type: "workspace.removed" });
});
