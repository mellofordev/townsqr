import { expect, test } from "vitest";
import { updateChannelAccess } from "#/functions/channel-access.ts";
import {
	deletePost,
	findPeople,
	getFeed,
	publish,
	publishWithFiles,
} from "#/functions/feed.ts";
import { acceptOrganizationInvite } from "#/functions/invites.ts";
import { getWorkspaceSummary } from "#/functions/workspace.ts";
import { client, env, itemAt, login, setup } from "./fixtures.ts";

test("private files and mentions follow channel grants, including file-only messages", async () => {
	const { serveAttachment } = await import("#/server/post-media.ts");
	const { searchKnowledge } = await import("#/functions/knowledge.ts");
	const owner = await login("owner");
	const { organizationId } = await setup("Studio");
	const team = await getWorkspaceSummary();
	expect.assert(team?.inviteCode);
	const channelId = itemAt(team.channels).id;
	const member = await login("teammate");
	await acceptOrganizationInvite({ data: { inviteCode: team.inviteCode } });
	client.cookie = owner;
	const scope = { organizationId, channelId };
	const people = () => findPeople({ data: { ...scope, term: "team" } });
	const person = itemAt(await people());
	expect(person.name).toBe("teammate");
	const form = new FormData();
	form.set(
		"message",
		JSON.stringify({
			organizationId,
			target: { kind: "channel", channelId },
			body: "",
		}),
	);
	form.append(
		"file",
		new File(["<svg></svg>"], "diagram.svg", { type: "image/png" }),
	);
	form.append(
		"file",
		new File([Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10])], "chart.png"),
	);
	const root = await publishWithFiles({ data: form });
	const reply = {
		organizationId,
		target: { kind: "reply" as const, parentId: root },
		body: "Review @teammate",
		mentions: [person],
	};
	await expect(
		publish({ data: { ...reply, body: "Review @teammate2" } }),
	).rejects.toMatchObject({ status: 403 });
	await publish({ data: reply });
	const feed = () => getFeed({ data: { ...scope, before: null } });
	const [message, answer] = (await feed()).posts;
	expect.assert(message && answer);
	expect(message.body).toBe("");
	expect(answer.mentions).toEqual([person]);
	expect(message.attachments.map((f) => f.preview)).toEqual([
		null,
		"image/png",
	]);
	const read = (i: number) =>
		serveAttachment(
			new Request(
				`http://localhost:3000/api/attachments?workspace=${organizationId}&post=${root}&file=${itemAt(message.attachments, i).id}`,
			),
		);
	expect(
		(
			await searchKnowledge({ data: { organizationId, filesOnly: true } })
		).sources.map((source) => source.id),
	).toEqual([root]);
	client.cookie = member;
	const svg = await read(0);
	expect(svg.headers.get("content-disposition")).toContain("attachment;");
	expect(await svg.text()).toBe("<svg></svg>");
	const image = await read(1);
	expect(image.headers.get("content-type")).toBe("image/png");
	await image.arrayBuffer();
	const files = () =>
		searchKnowledge({
			data: { organizationId, term: "diagram.svg", filesOnly: true },
		});
	expect((await files()).sources).toMatchObject([
		{ id: root, body: "diagram.svg, chart.png" },
	]);
	client.cookie = owner;
	await updateChannelAccess({ data: { ...scope, restricted: true } });
	expect(await people()).toEqual([]);
	await expect(publish({ data: reply })).rejects.toMatchObject({ status: 403 });
	client.cookie = member;
	expect((await read(0)).status).toBe(404);
	expect((await files()).sources).toEqual([]);
	await expect(publishWithFiles({ data: form })).rejects.toMatchObject({
		status: 404,
	});
	client.cookie = owner;
	expect((await env.ATTACHMENTS?.list())?.objects).toHaveLength(2);
	await deletePost({ data: { organizationId, postId: root } });
	expect((await env.ATTACHMENTS?.list())?.objects).toHaveLength(0);
	expect((await read(1)).status).toBe(404);
	expect((await feed()).posts[0]).toMatchObject({
		body: null,
		attachments: [],
	});
});

test("server rejects empty, oversized and excessive drafts before uploading files", async () => {
	await login("author");
	const { organizationId } = await setup("Team");
	const team = await getWorkspaceSummary();
	expect.assert(team);
	const target = {
		kind: "channel" as const,
		channelId: itemAt(team.channels).id,
	};
	const publishBody = (body: string) =>
		publish({ data: { organizationId, target, body } });
	await expect(publishBody(" ")).rejects.toThrow();
	await expect(publishBody("a".repeat(20_001))).rejects.toThrow();
	await publishBody("a".repeat(20_000));
	const data = new FormData();
	data.set("message", JSON.stringify({ organizationId, target, body: "" }));
	data.append("file", new File([""], "empty.txt"));
	await expect(publishWithFiles({ data })).rejects.toThrow(/empty/i);
	for (let i = 0; i < 5; i++)
		data.append("file", new File(["contents"], "note.txt"));
	await expect(publishWithFiles({ data })).rejects.toThrow();
	expect((await env.ATTACHMENTS?.list())?.objects).toHaveLength(0);
});

test("video previews verify their bytes and stream only authorized ranges", async () => {
	const { serveAttachment } = await import("#/server/post-media.ts");
	const owner = await login("producer");
	const { organizationId } = await setup("Studio");
	const team = await getWorkspaceSummary();
	expect.assert(team?.inviteCode);
	const channelId = itemAt(team.channels).id;
	const data = new FormData();
	data.set(
		"message",
		JSON.stringify({
			organizationId,
			target: { kind: "channel", channelId },
			body: "",
		}),
	);
	const mp4 = "\0\0\0\x10ftypisom\0\0\0\0abcdef";
	data.append("file", new File([mp4], "clip.mp4"));
	data.append(
		"file",
		new File(
			[
				new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x87, 0x42, 0x82, 0x84]),
				"webm",
			],
			"clip.webm",
		),
	);
	data.append("file", new File(["\0\0\0\x10ftypqt  \0\0\0\0"], "clip.mov"));
	data.append("file", new File(["<html>"], "fake.mp4", { type: "video/mp4" }));
	const id = await publishWithFiles({ data });
	const [message] = (
		await getFeed({ data: { organizationId, channelId, before: null } })
	).posts;
	expect.assert(message);
	expect(message.attachments.map((file) => file.preview)).toEqual([
		"video/mp4",
		"video/webm",
		"video/quicktime",
		null,
	]);
	const read = (index: number, range?: string, download = false) =>
		serveAttachment(
			new Request(
				`http://localhost:3000/api/attachments?workspace=${organizationId}&post=${id}&file=${itemAt(message.attachments, index).id}${download ? "&download=1" : ""}`,
				{ headers: range ? { Range: range } : {} },
			),
		);
	const fake = await read(3);
	expect(fake.headers.get("Content-Type")).toBe("application/octet-stream");
	expect(fake.headers.get("Content-Disposition")).toContain("attachment;");
	await fake.arrayBuffer();
	const viewer = await login("viewer");
	await acceptOrganizationInvite({ data: { inviteCode: team.inviteCode } });
	const middle = await read(0, "bytes=4-7");
	expect(middle.status).toBe(206);
	expect(middle.headers.get("Content-Range")).toBe("bytes 4-7/22");
	expect(middle.headers.get("Content-Length")).toBe("4");
	expect(middle.headers.get("Content-Type")).toBe("video/mp4");
	expect(middle.headers.get("Accept-Ranges")).toBe("bytes");
	expect(await middle.text()).toBe("ftyp");
	expect(await (await read(0, "bytes=-3")).text()).toBe("def");
	expect(await (await read(0, "bytes=16-")).text()).toBe("abcdef");
	expect(await (await read(0, "bytes=20-100")).text()).toBe("ef");
	const invalid = await read(0, "bytes=22-");
	expect(invalid.status).toBe(416);
	expect(invalid.headers.get("Content-Range")).toBe("bytes */22");
	const full = await read(0, undefined, true);
	expect(full.status).toBe(200);
	expect(full.headers.get("Content-Disposition")).toContain("attachment;");
	expect(await full.text()).toBe(mp4);
	// Simulate a video uploaded before the preview field supported videos.
	await env.WORKSPACE_DB_001.prepare(
		"UPDATE post SET attachments=json_set(attachments, '$[0].preview', NULL) WHERE id=?",
	)
		.bind(id)
		.run();
	const old = await read(0, "bytes=16-");
	expect(old.headers.get("Content-Type")).toBe("video/mp4");
	expect(await old.text()).toBe("abcdef");
	client.cookie = owner;
	await updateChannelAccess({
		data: { organizationId, channelId, restricted: true },
	});
	client.cookie = viewer;
	expect((await read(0, "bytes=0-1")).status).toBe(404);
	expect((await read(1, "bytes=9999-")).status).toBe(404);
});
