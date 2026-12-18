import { expect, test } from "vitest";
import { updateChannelAccess } from "#/functions/channel-access.ts";
import { deleteChannel } from "#/functions/channels.ts";
import { deletePost, publish } from "#/functions/feed.ts";
import { acceptOrganizationInvite } from "#/functions/invites.ts";
import {
	getWorkspacePeople,
	getWorkspaceSummary,
} from "#/functions/workspace.ts";
import { client, env, itemAt, login, setup } from "./fixtures.ts";

test("the DM directory and ontology keep memberships and visible sources scoped to the workspace", async () => {
	const { searchKnowledge } = await import("#/functions/knowledge.ts");
	const { entitiesFor, connectionsFor, entityFilter } = await import(
		"#/lib/ontology-graph.ts"
	);
	const owner = await login("author");
	const { organizationId } = await setup("Studio");
	const directory = () => getWorkspacePeople({ data: { organizationId } });
	expect(await directory()).toEqual([]);
	const workspace = await getWorkspaceSummary();
	expect.assert(workspace?.inviteCode);
	const channelId = itemAt(workspace.channels).id;
	const guest = await login("teammate");
	await setup("Elsewhere");
	await expect(directory()).rejects.toMatchObject({ status: 404 });
	await acceptOrganizationInvite({
		data: { inviteCode: workspace.inviteCode },
	});
	const [author] = await directory();
	expect.assert(author);
	expect(author).toEqual({
		memberId: expect.any(String),
		name: "author",
		role: "owner",
	});
	const tagged = await publish({
		data: {
			organizationId,
			target: { kind: "channel", channelId },
			body: "@author joined [[team:Design]] for [[project:Design]].",
			mentions: [author],
		},
	});
	client.cookie = owner;
	expect(await directory()).toEqual([
		{ memberId: expect.any(String), name: "teammate", role: "member" },
	]);
	const reply = await publish({
		data: {
			organizationId,
			target: { kind: "reply", parentId: tagged },
			body: "[[project:design]] looks good.",
		},
	});
	const byPerson = () =>
		searchKnowledge({
			data: {
				organizationId,
				...entityFilter({ kind: "person", key: author.memberId }),
			},
		});
	client.cookie = guest;
	const sources = (await byPerson()).sources;
	expect(sources.map((item) => item.id)).toEqual([reply, tagged]);
	const nodes = entitiesFor(sources);
	const project = nodes.find((node) => node.id === "project:design");
	const team = nodes.find((node) => node.id === "team:design");
	const person = nodes.find((node) => node.ref.key === author.memberId);
	expect.assert(project && team && person);
	expect(person.sources.get(tagged)).toBe("tagged");
	expect(person.sources.get(reply)).toBe("author");
	expect(project.sources.size).toBe(2);
	expect(connectionsFor([project, team])).toMatchObject([
		{ relation: "mentioned with", posts: new Set([tagged]) },
	]);
	expect(connectionsFor([project, person])).toMatchObject([
		{ posts: new Set([tagged, reply]) },
	]);
	client.cookie = owner;
	await updateChannelAccess({
		data: { organizationId, channelId, restricted: true },
	});
	client.cookie = guest;
	expect(entitiesFor((await byPerson()).sources)).toEqual([]);
	expect(await directory()).toEqual([author]);
	client.cookie = "";
	await expect(directory()).rejects.toMatchObject({ status: 401 });
});

test("knowledge follows its source across grants, soft deletes, and workspace boundaries", async () => {
	const { searchKnowledge } = await import("#/functions/knowledge.ts");
	const owner = await login("knowledge-owner");
	const { organizationId } = await setup("Research");
	const team = await getWorkspaceSummary();
	expect.assert(team?.inviteCode);
	const channelId = itemAt(team.channels).id;
	const concept = { kind: "project" as const, key: "ATLAS" };
	const lookup = () => searchKnowledge({ data: { organizationId, concept } });
	const decisions = () =>
		searchKnowledge({ data: { organizationId, tagKind: "decision" } });
	const write = (body: string) =>
		publish({
			data: { organizationId, target: { kind: "channel", channelId }, body },
		});
	await write("First untagged post");
	const root = await write(
		"Shipping [[project: Atlas ]] by [[team:Design]] [[project:ATLAS]]",
	);
	const reply = await publish({
		data: {
			organizationId,
			target: { kind: "reply", parentId: root },
			body: "[[decision:Use navy]] for [[project:atlas]]",
		},
	});
	expect((await lookup()).sources).toMatchObject([
		{
			id: reply,
			threadId: root,
			replyTo: root,
			href: `/channels/general?post=${root}#comment-${reply}`,
		},
		{
			id: root,
			authoredBy: { name: "knowledge-owner" },
			inChannel: { id: channelId },
		},
	]);
	const source = itemAt((await lookup()).sources, 1);
	expect((await decisions()).sources.map((item) => item.id)).toEqual([reply]);
	expect(source.mentions).toHaveLength(2);
	expect(source.mentions).toContainEqual({
		kind: "team",
		label: "Design",
		key: "design",
	});
	expect(source.authoredBy).not.toHaveProperty("account");
	expect(
		(await searchKnowledge({ data: { organizationId, term: "untagged" } }))
			.sources,
	).toHaveLength(1);
	const guest = await login("knowledge-guest");
	await setup("Another workspace");
	await expect(lookup()).rejects.toMatchObject({ status: 404 });
	await acceptOrganizationInvite({ data: { inviteCode: team.inviteCode } });
	expect((await lookup()).sources).toHaveLength(2);
	client.cookie = owner;
	await updateChannelAccess({
		data: { organizationId, channelId, restricted: true },
	});
	client.cookie = guest;
	expect((await lookup()).sources).toEqual([]);
	expect((await decisions()).sources).toEqual([]);
	await expect(write("[[topic:forbidden]]")).rejects.toMatchObject({
		status: 404,
	});
	client.cookie = owner;
	expect(
		(
			await searchKnowledge({
				data: { organizationId, concept: { kind: "topic", key: "forbidden" } },
			})
		).sources,
	).toEqual([]);
	await deletePost({ data: { organizationId, postId: root } });
	expect((await lookup()).sources.map((s) => s.id)).toEqual([reply]);
	const edges = () =>
		env.WORKSPACE_DB_001.prepare(
			"select count(*) as n from post_concept",
		).first("n");
	expect(await edges()).toBe(2);
	await deleteChannel({ data: { organizationId, channelId } });
	expect(await edges()).toBe(0);
});
