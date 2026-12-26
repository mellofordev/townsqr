import type { ChannelId, WorkspaceId } from "@townsqr/contract/model";
import type { NodeId } from "@townsqr/contract/ontology";
import { expect, test } from "vitest";
import type { AppEnv } from "#/core/env.ts";
import {
	api,
	background,
	client,
	env,
	itemAt,
	login,
	setup,
	summary,
	workspaceDb,
	workspaces,
} from "./fixtures.ts";
import { withOntologyServices } from "./ontology-fakes.ts";

async function settle() {
	while (background.length) await Promise.all(background.splice(0));
}

function count(sql: string, ...values: unknown[]) {
	return workspaceDb()
		.prepare(sql)
		.bind(...values)
		.first<number>("n");
}

async function workspace(name = "Studio") {
	const owner = await login(`${name.toLowerCase()}-owner`);
	const { organizationId } = await setup(name);
	const team = await summary();
	expect.assert(team?.inviteCode);
	const channelId = itemAt(team.channels).id;
	const write = (body: string, parentId?: string) =>
		api.posts.create({
			organizationId,
			target: parentId
				? { kind: "reply", parentId: parentId as never }
				: { kind: "channel", channelId },
			body,
		});
	return {
		owner,
		organizationId,
		channelId,
		inviteCode: team.inviteCode,
		write,
	};
}

function ring() {
	expect.assert(workspaces.ring);
	return workspaces.ring();
}

async function consolidateNow() {
	await workspaceDb()
		.prepare("update schedule set due_at = 0 where task = 'consolidate'")
		.run();
	await ring();
	await settle();
}

async function join(inviteCode: string, name: string) {
	const cookie = await login(name);
	await api.workspaces.join({ inviteCode });
	return cookie;
}

test("posts, replies and files become linked nodes that reference people by ID", async () => {
	const { owner, organizationId, channelId, inviteCode, write } =
		await workspace();
	const guest = await join(inviteCode, "guest");
	const [author] = await api.workspaces.people({ organizationId });
	expect.assert(author);
	const root = await api.posts.create({
		organizationId,
		target: { kind: "channel", channelId },
		body: "@studio-owner can you review the Atlas launch plan?",
		mentions: [author],
		files: [new File(["# plan"], "atlas-plan.md")],
	});
	client.cookie = owner;
	const reply = await write("Looks good to me", root);
	const pointer = await write(
		`Context for the launch: /studio/channels/general/posts/${root}`,
	);
	await settle();
	expect(await count("select count(*) as n from node")).toBe(4);
	expect(await count("select count(*) as n from entity")).toBe(2);
	expect(
		await count(
			"select count(*) as n from link where type = 'reply_to' and from_id = ? and to_id = ?",
			reply,
			root,
		),
	).toBe(1);
	expect(
		await count(
			"select count(*) as n from link where type = 'links_to' and from_id = ?",
			pointer,
		),
	).toBe(1);

	const { node, neighbors, links } = await api.ontology.node({
		organizationId,
		nodeId: root as unknown as NodeId,
	});
	expect(node).toMatchObject({
		kind: "post",
		author: { name: "guest" },
		mentions: [{ name: "studio-owner" }],
		channel: { id: channelId, slug: "general" },
	});
	expect(neighbors.map((n) => n.kind).sort()).toEqual([
		"artifact",
		"post",
		"reply",
	]);
	expect(links.map((l) => l.type).sort()).toEqual([
		"answers",
		"attaches",
		"links_to",
		"reply_to",
	]);
	expect(node.status).toBe("answered");

	await env.CORE_DB.prepare(
		"update user set name = 'Guest Renamed' where name = 'guest'",
	).run();
	const renamed = await api.ontology.search({
		organizationId,
		personId: node.author.id,
	});
	expect(renamed.nodes.map((n) => n.id)).toContain(root);
	expect(
		renamed.nodes.every(
			(n) => n.author.name === "Guest Renamed" || n.mentions.length,
		),
	).toBe(true);
	const mentioned = await api.ontology.search({
		organizationId,
		personId: itemAt(node.mentions).id,
	});
	expect(mentioned.nodes.map((n) => n.id)).toEqual(
		expect.arrayContaining([root, reply, pointer]),
	);
	client.cookie = guest;
	expect(
		(await api.ontology.search({ organizationId, query: "atlas-plan" })).nodes,
	).toMatchObject([{ kind: "artifact", postId: root, text: "atlas-plan.md" }]);
});

test("keyword search, heuristics and statuses work without AI bindings, in any script", async () => {
	const { organizationId, inviteCode, write } = await workspace();
	const question = await write("How do we rotate the staging keys?");
	await write("ഞങ്ങൾ നാളെ റിലീസ് ചെയ്യും");
	await settle();
	const status = () =>
		api.ontology.search({ organizationId, query: "staging keys" });
	expect((await status()).nodes).toMatchObject([
		{ id: question, status: "open_question" },
	]);
	expect((await status()).semantic).toBe(false);
	expect(
		(await api.ontology.search({ organizationId, query: "റിലീസ്" })).nodes,
	).toHaveLength(1);
	expect(
		(await api.ontology.search({ organizationId, query: "ro" })).nodes.map(
			(n) => n.id,
		),
	).toContain(question);

	await join(inviteCode, "helper");
	await api.posts.create({
		organizationId,
		target: { kind: "reply", parentId: question },
		body: "Use the rotate script in ops",
	});
	await settle();
	expect((await status()).nodes[0]?.status).toBe("answered");
	expect(
		(await api.ontology.search({ organizationId, status: "answered" })).nodes,
	).toHaveLength(1);
});

test("ingest embeds content, derives links and corrects statuses as the workspace moves on", async () => {
	const { index, calls } = withOntologyServices(env);
	const { organizationId, channelId, write } = await workspace();
	const question = await write("Which region should Atlas deploy to?");
	await settle();
	const answer = await write(
		"Answer: Atlas should deploy to the Frankfurt region for latency",
	);
	await settle();
	const navy = await write("We decided to use navy as the Atlas brand color");
	await settle();
	const teal = await write(
		"We decided to use teal as the Atlas brand color instead of navy",
	);
	await settle();

	expect(index.vectors.size).toBe(4);
	expect(calls.some((c) => c.model.includes("embeddinggemma"))).toBe(true);
	const byId = async (id: string) =>
		(
			await api.ontology.node({
				organizationId,
				nodeId: id as unknown as NodeId,
			})
		).node;
	expect((await byId(question)).status).toBe("answered");
	expect((await byId(navy)).status).toBe("superseded");
	expect((await byId(teal)).status).toBe("decision");

	const found = await api.ontology.search({
		organizationId,
		query: "Atlas brand color",
	});
	expect(found.semantic).toBe(true);
	expect(found.nodes[0]?.id).toBe(teal);

	const triage = await api.ontology.triage({
		organizationId,
		nodeId: question as unknown as NodeId,
	});
	expect(triage.related).toContainEqual(
		expect.objectContaining({
			relation: "answers",
			incoming: true,
			node: expect.objectContaining({ id: answer }),
		}),
	);

	const pack = await api.ontology.context({
		organizationId,
		question: "What is the Atlas brand color?",
		audienceChannelId: channelId as ChannelId,
	});
	const old = pack.items.find((item) => String(item.node.id) === navy);
	expect(old?.supersededBy).toBe(teal);

	await api.posts.remove({ organizationId, postId: navy });
	expect(index.vectors.size).toBe(3);
	expect(
		await count(
			"select count(*) as n from link where to_id = ? or from_id = ?",
			navy,
			navy,
		),
	).toBe(0);
	expect((await byId(teal)).status).toBe("decision");
});

test("restricted channels hide nodes, links and catch-up items while admins see everything", async () => {
	const { owner, organizationId, channelId, inviteCode, write } =
		await workspace();
	await api.channels.create({ organizationId, name: "leads" });
	const secret = itemAt(
		((await summary())?.channels ?? []).filter((c) => c.slug === "leads"),
	);
	await api.channels.updateAccess({
		organizationId,
		channelId: secret.id,
		restricted: true,
	});
	const open = await write("Should we hire a second designer?");
	const hidden = await api.posts.create({
		organizationId,
		target: { kind: "channel", channelId: secret.id },
		body: `Budget approved, see /studio/channels/general/posts/${open}`,
	});
	await settle();
	const member = await join(inviteCode, "member");
	const ids = async () =>
		(await api.ontology.search({ organizationId })).nodes.map((n) => n.id);
	expect(await ids()).toEqual([open]);
	expect(
		(
			await api.ontology.node({
				organizationId,
				nodeId: open as unknown as NodeId,
			})
		).links,
	).toEqual([]);
	await expect(
		api.ontology.node({ organizationId, nodeId: hidden as unknown as NodeId }),
	).rejects.toMatchObject({ status: 404 });
	expect(
		(await api.ontology.search({ organizationId, query: "budget" })).nodes,
	).toEqual([]);
	const catchUp = await api.ontology.catchUp({ organizationId });
	expect(catchUp.openQuestions.map((n) => n.id)).toEqual([open]);
	await expect(
		api.ontology.context({
			organizationId,
			question: "budget",
			audienceChannelId: secret.id,
		}),
	).rejects.toMatchObject({ status: 404 });

	client.cookie = owner;
	expect(await ids()).toEqual([hidden, open]);
	expect(
		(
			await api.ontology.node({
				organizationId,
				nodeId: open as unknown as NodeId,
			})
		).links,
	).toMatchObject([{ type: "links_to", from: hidden, to: open }]);
	const forGeneral = await api.ontology.context({
		organizationId,
		question: "budget approved",
		audienceChannelId: channelId,
	});
	expect(forGeneral.items).toEqual([]);
	client.cookie = member;
	await expect(
		api.ontology.search({ organizationId: "missing" as WorkspaceId }),
	).rejects.toMatchObject({ status: 404 });
});

test("catch-up surfaces replies and mentions since the last visit", async () => {
	const { owner, organizationId, inviteCode, write } = await workspace();
	const mine = await write("Draft of the Q3 roadmap is ready");
	await join(inviteCode, "teammate");
	await api.posts.create({
		organizationId,
		target: { kind: "reply", parentId: mine },
		body: "Left comments on the roadmap",
	});
	await settle();
	client.cookie = owner;
	const first = await api.ontology.catchUp({ organizationId });
	expect(first.forYou.map((n) => n.text)).toEqual([
		"Left comments on the roadmap",
	]);
	await api.ontology.markSeen({ organizationId });
	expect((await api.ontology.catchUp({ organizationId })).forYou).toEqual([]);
});

test("consolidation adopts posts without nodes and cleanup follows deletions", async () => {
	const { index } = withOntologyServices(env);
	const { organizationId, channelId, write } = await workspace();
	await write("Existing message from before the ontology");
	await write("Another existing message");
	await settle();
	expect(index.vectors.size).toBe(2);
	await workspaceDb().prepare("delete from node").run();
	expect(await count("select count(*) as n from node")).toBe(0);
	await consolidateNow();
	expect(await count("select count(*) as n from node")).toBe(2);
	expect(
		await count("select count(*) as n from node where index_state = 'indexed'"),
	).toBe(2);
	expect(index.vectors.size).toBe(2);

	await api.channels.remove({ organizationId, channelId });
	expect(await count("select count(*) as n from node")).toBe(0);
	expect(await count("select count(*) as n from node_fts")).toBe(0);
	expect(index.vectors.size).toBe(0);
});

test("deleting a workspace removes its ontology and vectors", async () => {
	const { index } = withOntologyServices(env);
	const { organizationId, write } = await workspace();
	await write("Something worth remembering");
	await settle();
	expect(index.vectors.size).toBe(1);
	await api.workspaces.remove({ organizationId });
	await expect(count("select count(*) as n from node")).rejects.toThrow(
		/no such table/,
	);
	expect(index.vectors.size).toBe(0);
});

test("ingest waits in the outbox until delivered, even across a restart", async () => {
	const { index } = withOntologyServices(env);
	const { write } = await workspace();
	const before = Date.now();
	const postId = await write("Shipping the Atlas beta on Friday");
	expect(await count("select count(*) as n from outbox")).toBe(1);
	expect(
		await count("select due_at as n from schedule where task = 'consolidate'"),
	).toBeGreaterThanOrEqual(before + 60 * 60 * 1000);

	expect.assert(workspaces.restart);
	workspaces.restart();
	await settle();
	expect(await count("select count(*) as n from outbox")).toBe(0);
	expect(
		await count(
			"select count(*) as n from node where id = ? and index_state = 'indexed'",
			postId,
		),
	).toBe(1);
	expect(index.vectors.size).toBe(1);
});

test("a failed queue send stays in the outbox and is retried", async () => {
	withOntologyServices(env);
	const sent: unknown[] = [];
	let fail = true;
	env.KNOWLEDGE_QUEUE = {
		sendBatch: async (messages: Iterable<{ body: unknown }>) => {
			if (fail) throw new Error("Queue unavailable");
			for (const message of messages) sent.push(message.body);
		},
	} as unknown as AppEnv["KNOWLEDGE_QUEUE"];
	const { organizationId, write } = await workspace();
	const postId = await write("Retry me");
	await settle();
	expect(sent).toEqual([]);
	expect(
		await count("select attempts as n from outbox where kind = 'ingest'"),
	).toBe(1);
	expect(await count("select available_at as n from outbox")).toBeGreaterThan(
		Date.now(),
	);

	fail = false;
	await workspaceDb().prepare("update outbox set available_at = 0").run();
	await ring();
	expect(sent).toEqual([{ organizationId, nodeIds: [postId] }]);
	expect(await count("select count(*) as n from outbox")).toBe(0);
});
