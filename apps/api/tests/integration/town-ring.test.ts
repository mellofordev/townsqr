import type { ChannelId, PostId, WorkspaceId } from "@townsqr/contract/model";
import { type ServerEvent, serverEvent } from "@townsqr/contract/sync";
import { expect, test, vi } from "vitest";
import {
	api,
	client,
	enableRoom,
	env,
	login,
	setup,
	socketRequest,
	summary,
} from "./fixtures.ts";

test("someone in a Town can ring channel members who aren't there yet", async () => {
	const { upgrade } = await import("#/modules/realtime/gateway.ts");
	await enableRoom();
	const owner = await login("ada");
	const { organizationId } = await setup("Studio");
	const workspace = await summary();
	expect.assert(workspace?.inviteCode);
	const channelId = workspace.channels[0]?.id as ChannelId;
	const ben = await login("ben");
	await api.workspaces.join({ inviteCode: workspace.inviteCode });
	const cy = await login("cy");
	await api.workspaces.join({ inviteCode: workspace.inviteCode });
	const dee = await login("dee");
	await api.workspaces.join({ inviteCode: workspace.inviteCode });
	client.cookie = owner;
	await api.agents.create({ organizationId, kind: "codex", name: "Scout" });
	const people = await api.workspaces.people({ organizationId });
	const id = (name: string) => {
		const found = people.find((person) => person.name === name)?.memberId;
		expect.assert(found);
		return found;
	};
	const as = (cookie: string) => {
		client.cookie = cookie;
	};
	const rings = async (cookie: string) => {
		as(cookie);
		const page = await api.notifications.list({ organizationId, before: null });
		return page.items.filter((item) => item.kind === "ring");
	};

	const ticketed = await socketRequest(
		owner,
		organizationId as WorkspaceId,
		channelId,
	);
	const response = await upgrade(ticketed, env);
	const ws = (response as import("miniflare").Response).webSocket;
	expect.assert(ws);
	const events: ServerEvent[] = [];
	ws.addEventListener("message", (event) =>
		events.push(serverEvent.parse(JSON.parse(String(event.data)))),
	);
	ws.accept();
	ws.send(JSON.stringify({ type: "start" }));
	await vi.waitFor(() =>
		expect(events.some((event) => event.type === "town" && event.self)).toBe(
			true,
		),
	);
	const roster = events.find((event) => event.type === "town" && event.self);
	expect.assert(roster?.type === "town" && roster.postId);
	const postId = roster.postId as PostId;
	expect(roster.peers).toMatchObject([{ name: "ada" }]);
	expect(roster.peers[0]?.memberId).toBeTruthy();

	as(dee);
	await api.notifications.setPreference({
		organizationId,
		channelId,
		level: "none",
	});
	await expect(api.town.ring({ organizationId, postId })).rejects.toMatchObject(
		{ code: "BAD_REQUEST" },
	);

	as(owner);
	expect(await api.town.ring({ organizationId, postId })).toEqual({ rung: 2 });
	expect(await rings(ben)).toMatchObject([
		{ actor: { name: "ada" }, channelId, postId, read: false },
	]);
	expect(await rings(cy)).toHaveLength(1);
	expect(await rings(dee)).toEqual([]);
	expect(await rings(owner)).toEqual([]);

	expect(await api.town.ring({ organizationId, postId })).toEqual({ rung: 0 });
	expect(
		await api.town.ring({ organizationId, postId, memberIds: [id("dee")] }),
	).toEqual({ rung: 0 });
	await expect(
		api.town.ring({ organizationId, postId: channelId as unknown as PostId }),
	).rejects.toThrow();
	ws.close();
});

test("an ended Town remembers who joined and how long it ran", async () => {
	const { upgrade } = await import("#/modules/realtime/gateway.ts");
	await enableRoom();
	const owner = await login("ada");
	const { organizationId } = await setup("Studio");
	const workspace = await summary();
	expect.assert(workspace?.inviteCode);
	const channelId = workspace.channels[0]?.id as ChannelId;
	const ben = await login("ben");
	await api.workspaces.join({ inviteCode: workspace.inviteCode });
	const connect = async (cookie: string) => {
		const response = await upgrade(
			await socketRequest(cookie, organizationId as WorkspaceId, channelId),
			env,
		);
		const ws = (response as import("miniflare").Response).webSocket;
		expect.assert(ws);
		const events: ServerEvent[] = [];
		ws.addEventListener("message", (event) =>
			events.push(serverEvent.parse(JSON.parse(String(event.data)))),
		);
		ws.accept();
		const send = (payload: object) => ws.send(JSON.stringify(payload));
		const town = () => events.filter((event) => event.type === "town").at(-1);
		return { ws, send, town };
	};
	const a = await connect(owner);
	const b = await connect(ben);
	a.send({ type: "start" });
	await vi.waitFor(() => expect(b.town()?.postId).toBeTruthy());
	const postId = b.town()?.postId as PostId;
	b.send({ type: "join", postId });
	await vi.waitFor(() => expect(a.town()).toMatchObject({ count: 2 }));
	b.send({ type: "leave" });
	await vi.waitFor(() => expect(a.town()).toMatchObject({ count: 1 }));
	a.send({ type: "leave" });
	await vi.waitFor(() => expect(b.town()).toMatchObject({ count: 0 }));

	client.cookie = owner;
	const { posts } = await api.posts.feed({
		organizationId,
		channelId,
		before: null,
	});
	const town = posts.find((post) => post.id === postId)?.town;
	expect(town).toMatchObject({
		status: "ended",
		summary: { people: [{ name: "ada" }, { name: "ben" }] },
	});
	expect.assert(town?.status === "ended" && town.summary);
	expect(town.summary.duration).toBeGreaterThanOrEqual(0);
	a.ws.close();
	b.ws.close();
});
