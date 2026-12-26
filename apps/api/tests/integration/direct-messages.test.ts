import { mergeHistory } from "@townsqr/client/direct-messages";
import type { MessageId } from "@townsqr/contract/model";
import { expect, test, vi } from "vitest";
import { newMessageId } from "#/core/ids.ts";
import {
	api,
	client,
	enableRoom,
	env,
	itemAt,
	login,
	setup,
	summary,
	watchWorkspace,
	workspaceDb,
} from "./fixtures.ts";

test("direct messages persist across both ends, are retry-safe and stay private even from owners", async () => {
	await enableRoom();
	const owner = await login("dm-owner");
	const { organizationId } = await setup("Studio");
	const team = await summary();
	expect.assert(team?.inviteCode);
	const join = { inviteCode: team.inviteCode };
	const inbox = () => api.dms.inbox({ organizationId });
	const history = (peerId: string | null) =>
		api.dms.history({ organizationId, peerId, before: null });
	const send = (
		peerId: string | null,
		body: string,
		clientId: string = crypto.randomUUID(),
	) => api.dms.send({ organizationId, peerId, body, clientId });
	expect(await inbox()).toMatchObject([{ memberId: null, latest: null }]);
	const a = await login("dm-a");
	await expect(inbox()).rejects.toMatchObject({ status: 404 });
	await expect(send(null, "outside")).rejects.toMatchObject({ status: 404 });
	await api.workspaces.join(join);
	const b = await login("dm-b");
	await api.workspaces.join(join);
	const aId = (await inbox()).find(
		(person) => person.name === "dm-a",
	)?.memberId;
	expect.assert(aId);
	client.cookie = a;
	const bId = (await inbox()).find(
		(person) => person.name === "dm-b",
	)?.memberId;
	expect.assert(bId);

	const first = await watchWorkspace(a, organizationId);
	const second = await watchWorkspace(b, organizationId);
	const admin = await watchWorkspace(owner, organizationId);
	const clientId = crypto.randomUUID();
	const body = "Private [[project:Secret]]\nsecond line";
	const id = await send(bId, `  ${body} `, clientId);
	expect(await send(bId, body, clientId)).toBe(id);
	await expect(send(null, body, clientId)).rejects.toMatchObject({
		status: 409,
	});
	await expect(send(bId, "  ")).rejects.toThrow();
	await expect(send(bId, "x".repeat(20_001))).rejects.toThrow();
	type Socket = typeof first;
	const dms = (socket: Socket) =>
		socket.changes().filter((change) => change.kind === "dm.created");
	const alerts = (socket: Socket) =>
		socket.changes().filter((change) => change.kind === "notification.created");
	await vi.waitFor(() =>
		expect(dms(second)).toMatchObject([
			{ kind: "dm.created", peerId: aId, message: { id, body, mine: false } },
		]),
	);
	expect(dms(first)).toMatchObject([
		{ kind: "dm.created", peerId: bId, message: { id, body, mine: true } },
	]);
	expect((await history(bId)).messages).toMatchObject([
		{ id, body, mine: true },
	]);
	await send(null, "personal note");
	expect((await history(null)).messages).toMatchObject([
		{ body: "personal note", mine: true },
	]);
	client.cookie = b;
	expect((await history(null)).messages).toEqual([]);
	expect((await history(aId)).messages).toMatchObject([
		{ id, body, mine: false },
	]);
	expect(
		(await inbox()).find((person) => person.memberId === aId)?.latest,
	).toMatchObject({
		id,
		preview: body,
		mine: false,
	});
	await send(aId, "reply");
	await vi.waitFor(() => expect(dms(first)).toHaveLength(3));
	expect(dms(first)).toMatchObject([
		{ peerId: bId },
		{ peerId: null, message: { body: "personal note", mine: true } },
		{ peerId: bId, message: { body: "reply", mine: false } },
	]);
	expect(dms(second)).toMatchObject([
		{ peerId: aId },
		{ peerId: aId, message: { body: "reply", mine: true } },
	]);
	expect(admin.changes()).toEqual([]);
	expect(alerts(second)).toMatchObject([
		{ notification: { kind: "dm", actor: { memberId: aId }, preview: body } },
	]);
	await vi.waitFor(() =>
		expect(alerts(first)).toMatchObject([
			{
				notification: {
					kind: "dm",
					actor: { memberId: bId },
					preview: "reply",
				},
			},
		]),
	);
	for (const { ws } of [first, second, admin]) ws.close();

	client.cookie = owner;
	expect((await history(aId)).messages).toEqual([]);
	expect((await history(bId)).messages).toEqual([]);
	expect((await inbox()).every((person) => !person.latest)).toBe(true);
	client.cookie = a;
	expect((await history(bId)).messages).toMatchObject([
		{ id, body, mine: true },
		{ body: "reply", mine: false },
	]);
	expect(
		(await api.posts.feed({ organizationId, channelId: null, before: null }))
			.posts,
	).toEqual([]);
	expect((await api.ontology.search({ organizationId })).nodes).toEqual([]);

	await env.CORE_DB.prepare("delete from organization_member where id = ?")
		.bind(bId)
		.run();
	await expect(history(bId)).rejects.toMatchObject({ status: 404 });
	await expect(send(bId, "gone")).rejects.toMatchObject({ status: 404 });
	client.cookie = b;
	await expect(history(aId)).rejects.toMatchObject({ status: 404 });
	await api.workspaces.join(join);
	expect((await history(aId)).messages).toEqual([]);
});

test("Yourself is workspace scoped and pages backwards without gaps as new messages arrive", async () => {
	const owner = await login("notes");
	const { organizationId } = await setup("Home");
	const send = (body: string) =>
		api.dms.send({
			organizationId,
			peerId: null,
			body,
			clientId: crypto.randomUUID(),
		});
	const history = (before: MessageId | null) =>
		api.dms.history({ organizationId, peerId: null, before });
	const first = await send("first");
	await workspaceDb()
		.prepare(`
		insert into direct_message (id,conversation,sender_id,client_id,body)
		select value,conversation,sender_id,'seed-' || key,'note ' || key
		from direct_message,json_each(?) where direct_message.id = ?
	`)
		.bind(JSON.stringify(Array.from({ length: 50 }, newMessageId)), first)
		.run();
	const page = await history(null);
	expect(page.messages).toHaveLength(50);
	expect(page.before).toBe(itemAt(page.messages).id);
	expect.assert(page.before);
	await send("newest");
	const earlier = await history(page.before);
	expect(earlier.messages).toMatchObject([
		{ id: first, body: "first", mine: true },
	]);
	expect(earlier.before).toBeNull();
	const loaded = {
		before: earlier.before,
		messages: [...earlier.messages, ...page.messages],
	};
	const refreshed = mergeHistory(loaded, await history(null));
	expect(refreshed.messages.map((message) => message.body)).toEqual([
		...loaded.messages.map((message) => message.body),
		"newest",
	]);
	expect(refreshed.before).toBeNull();
	// A reconnect without overlap must retain the new cursor for backfill.
	expect(mergeHistory(earlier, page)).toEqual(page);
	await login("other-owner");
	const other = await setup("Other");
	const second = await summary();
	expect.assert(second?.inviteCode);
	client.cookie = owner;
	await api.workspaces.join({ inviteCode: second.inviteCode });
	const contacts = await api.dms.inbox(other);
	expect(itemAt(contacts)).toMatchObject({ memberId: null, latest: null });
	const member = itemAt(contacts, 1).memberId;
	expect.assert(member);
	await expect(
		api.dms.send({
			organizationId,
			peerId: member,
			body: "wrong workspace",
			clientId: crypto.randomUUID(),
		}),
	).rejects.toMatchObject({ status: 404 });
	await expect(
		api.dms.history({ organizationId, peerId: member, before: null }),
	).rejects.toMatchObject({ status: 404 });
	client.cookie = "";
	await expect(history(null)).rejects.toMatchObject({ status: 401 });
});
