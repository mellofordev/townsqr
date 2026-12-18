import { expect, test, vi } from "vitest";
import {
	getDirectInbox,
	getDirectMessages,
	sendDirectMessage,
} from "#/functions/direct-messages.ts";
import { getFeed } from "#/functions/feed.ts";
import { acceptOrganizationInvite } from "#/functions/invites.ts";
import { getWorkspaceSummary } from "#/functions/workspace.ts";
import { mergeHistory } from "#/store/direct-messages.ts";
import { client, env, itemAt, login, mf, setup } from "./fixtures.ts";

test("direct messages persist across both ends, are retry-safe and stay private even from owners", async () => {
	const { searchKnowledge } = await import("#/functions/knowledge.ts");
	const { enableRoom } = await import("./room-worker.ts");
	const { upgrade } = await import("#/server/realtime.ts");
	await enableRoom(mf, env);
	const owner = await login("dm-owner");
	const { organizationId } = await setup("Studio");
	const team = await getWorkspaceSummary();
	expect.assert(team?.inviteCode);
	const join = { data: { inviteCode: team.inviteCode } };
	const inbox = () => getDirectInbox({ data: { organizationId } });
	const history = (peerId: string | null) =>
		getDirectMessages({ data: { organizationId, peerId, before: null } });
	const send = (
		peerId: string | null,
		body: string,
		clientId: string = crypto.randomUUID(),
	) => sendDirectMessage({ data: { organizationId, peerId, body, clientId } });
	expect(await inbox()).toMatchObject([{ memberId: null, latest: null }]);
	const a = await login("dm-a");
	await expect(inbox()).rejects.toMatchObject({ status: 404 });
	await expect(send(null, "outside")).rejects.toMatchObject({ status: 404 });
	await acceptOrganizationInvite(join);
	const b = await login("dm-b");
	await acceptOrganizationInvite(join);
	const aId = (await inbox()).find(
		(person) => person.name === "dm-a",
	)?.memberId;
	expect.assert(aId);
	client.cookie = a;
	const bId = (await inbox()).find(
		(person) => person.name === "dm-b",
	)?.memberId;
	expect.assert(bId);

	const connect = async (cookie: string) => {
		const origin = "http://localhost:3000";
		const response = await upgrade(
			new Request(`${origin}/api/realtime?workspace=${organizationId}`, {
				headers: { cookie, origin, Upgrade: "websocket" },
			}),
			env,
		);
		const ws = (response as import("miniflare").Response).webSocket;
		expect.assert(ws);
		const events: unknown[] = [];
		ws.addEventListener("message", (event) =>
			events.push(JSON.parse(String(event.data))),
		);
		ws.accept();
		return { ws, events };
	};
	const first = await connect(a);
	const second = await connect(b);
	const admin = await connect(owner);
	const changed = { type: "dm.changed" };
	const clientId = crypto.randomUUID();
	const body = "Private [[project:Secret]]\nsecond line";
	const id = await send(bId, `  ${body} `, clientId);
	expect(await send(bId, body, clientId)).toBe(id);
	await expect(send(null, body, clientId)).rejects.toMatchObject({
		status: 409,
	});
	await expect(send(bId, "  ")).rejects.toThrow();
	await expect(send(bId, "x".repeat(20_001))).rejects.toThrow();
	await vi.waitFor(() => expect(second.events).toEqual([changed]));
	expect(first.events).toEqual([changed]);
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
	await vi.waitFor(() =>
		expect(first.events).toEqual([changed, changed, changed]),
	);
	expect(second.events).toEqual([changed, changed]);
	expect(admin.events).toEqual([]);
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
		(await getFeed({ data: { organizationId, channelId: null, before: null } }))
			.posts,
	).toEqual([]);
	expect((await searchKnowledge({ data: { organizationId } })).sources).toEqual(
		[],
	);

	await env.CORE_DB.prepare("delete from organization_member where id = ?")
		.bind(bId)
		.run();
	await expect(history(bId)).rejects.toMatchObject({ status: 404 });
	await expect(send(bId, "gone")).rejects.toMatchObject({ status: 404 });
	client.cookie = b;
	await expect(history(aId)).rejects.toMatchObject({ status: 404 });
	await acceptOrganizationInvite(join);
	expect((await history(aId)).messages).toEqual([]);
});

test("Yourself is workspace scoped and pages backwards without gaps as new messages arrive", async () => {
	const owner = await login("notes");
	const { organizationId } = await setup("Home");
	const send = (body: string) =>
		sendDirectMessage({
			data: {
				organizationId,
				peerId: null,
				body,
				clientId: crypto.randomUUID(),
			},
		});
	const history = (before: number | null) =>
		getDirectMessages({ data: { organizationId, peerId: null, before } });
	const first = await send("first");
	await env.WORKSPACE_DB_001.prepare(`
		insert into direct_message (conversation,sender_id,client_id,body)
		select conversation,sender_id,'seed-' || value,'note ' || value
		from direct_message,json_each(?) where direct_message.id = ?
	`)
		.bind(JSON.stringify(Array.from({ length: 50 }, (_, i) => i)), first)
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
	expect(earlier.before).toBeUndefined();
	const loaded = {
		before: earlier.before,
		messages: [...earlier.messages, ...page.messages],
	};
	const refreshed = mergeHistory(loaded, await history(null));
	expect(refreshed.messages.map((message) => message.body)).toEqual([
		...loaded.messages.map((message) => message.body),
		"newest",
	]);
	expect(refreshed.before).toBeUndefined();
	// A reconnect without overlap must retain the new cursor for backfill.
	expect(mergeHistory(earlier, page)).toEqual(page);
	await login("other-owner");
	const other = await setup("Other");
	const second = await getWorkspaceSummary();
	expect.assert(second?.inviteCode);
	client.cookie = owner;
	await acceptOrganizationInvite({ data: { inviteCode: second.inviteCode } });
	const contacts = await getDirectInbox({ data: other });
	expect(itemAt(contacts)).toMatchObject({ memberId: null, latest: null });
	const member = itemAt(contacts, 1).memberId;
	expect.assert(member);
	await expect(
		sendDirectMessage({
			data: {
				organizationId,
				peerId: member,
				body: "wrong workspace",
				clientId: crypto.randomUUID(),
			},
		}),
	).rejects.toMatchObject({ status: 404 });
	await expect(
		getDirectMessages({
			data: { organizationId, peerId: member, before: null },
		}),
	).rejects.toMatchObject({ status: 404 });
	client.cookie = "";
	await expect(history(null)).rejects.toMatchObject({ status: 401 });
});
