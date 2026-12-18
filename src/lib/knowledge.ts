import { createServerFn } from "@tanstack/react-start";
import { and, desc, eq, inArray, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import {
	organizationChannel,
	post,
	postConcept,
} from "#/db/schema/workspace.ts";
import { organizationMember, user } from "#/db/schema.ts";
import { channelId, postId, workspaceId } from "#/lib/model.ts";
import { conceptKey, conceptKind } from "#/lib/ontology.ts";
import { visiblePost } from "#/server/authorization/workspace.ts";
import { openWorkspace } from "#/server/context.ts";

export const knowledgeQuery = z.object({
	organizationId: workspaceId,
	term: z.string().trim().max(120).optional(),
	concept: z
		.object({ kind: conceptKind, key: z.string().trim().min(1).max(120) })
		.optional(),
	channelId: channelId.optional(),
	threadId: postId.optional(),
	before: postId.optional(),
});

// Return an evidence-backed neighborhood, never an unfiltered directory of
// entities. Each result is a post with typed links to its author, channel,
// parent, thread and concepts. The same query can serve a future agent tool.
export const searchKnowledge = createServerFn({ method: "POST" })
	.validator(knowledgeQuery)
	.handler(async ({ data }) => {
		const { workspace, db, core } = await openWorkspace(data.organizationId);
		const { term, concept, threadId } = data;
		const matches = await db
			.select({
				id: post.id,
				body: post.body,
				createdAt: post.createdAt,
				authorId: post.authorId,
				authorName: post.authorName,
				channel: {
					id: organizationChannel.id,
					name: organizationChannel.name,
					slug: organizationChannel.slug,
				},
				parentId: post.parentId,
				rootId: post.rootId,
			})
			.from(post)
			.innerJoin(
				organizationChannel,
				eq(post.channelId, organizationChannel.id),
			)
			.where(
				and(
					visiblePost(workspace),
					ne(post.body, ""),
					data.before ? sql`${post.id} < ${data.before}` : undefined,
					data.channelId ? eq(post.channelId, data.channelId) : undefined,
					threadId
						? or(eq(post.id, threadId), eq(post.rootId, threadId))
						: undefined,
					term
						? or(
								sql`instr(lower(${post.body}), lower(${term})) > 0`,
								sql`instr(lower(${organizationChannel.name}), lower(${term})) > 0`,
								sql`instr(lower(${post.authorName}), lower(${term})) > 0`,
							)
						: undefined,
					concept
						? inArray(
								post.id,
								db
									.select({ id: postConcept.postId })
									.from(postConcept)
									.where(
										and(
											eq(postConcept.kind, concept.kind),
											eq(postConcept.key, conceptKey(concept.key)),
										),
									),
							)
						: undefined,
				),
			)
			.orderBy(desc(post.id))
			.limit(21);
		const page = matches.slice(0, 20);
		const ids = page.map((item) => item.id);
		const [links, authors] = await Promise.all([
			db.select().from(postConcept).where(inArray(postConcept.postId, ids)),
			core
				.select({
					account: user.id,
					memberId: organizationMember.id,
					name: user.name,
				})
				.from(organizationMember)
				.innerJoin(user, eq(organizationMember.userId, user.id))
				.where(
					and(
						eq(organizationMember.organizationId, workspace.id),
						inArray(user.id, [...new Set(page.map((item) => item.authorId))]),
					),
				),
		]);
		const sources = page.map(
			({ id, rootId, authorId, authorName, parentId, channel, ...source }) => {
				const author = authors.find((a) => a.account === authorId);
				const threadId = postId.parse(rootId ?? id);
				return {
					...source,
					id: postId.parse(id),
					threadId,
					replyTo: parentId,
					inChannel: channel,
					authoredBy: {
						memberId: author?.memberId ?? null,
						name: author?.name ?? authorName,
					},
					mentions: links
						.filter((link) => link.postId === id)
						.map(({ kind, key, label }) => ({ kind, key, label })),
					href: `/channels/${encodeURIComponent(channel.slug)}?post=${threadId}${parentId ? `#comment-${id}` : ""}`,
				};
			},
		);
		return {
			organizationId: data.organizationId,
			sources,
			before: matches.length > page.length ? sources.at(-1)?.id : undefined,
		};
	});
