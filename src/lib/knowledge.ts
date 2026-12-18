import { infiniteQueryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { and, desc, eq, inArray, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import {
	organizationChannel,
	post,
	postConcept,
} from "#/db/schema/workspace.ts";
import { organizationMember } from "#/db/schema.ts";
import { channelId, type PostId, postId, workspaceId } from "#/lib/model.ts";
import { conceptKey, conceptKind } from "#/lib/ontology.ts";
import { workspaceKeys } from "#/lib/query-keys.ts";
import type { Workspace } from "#/lib/workspace.ts";
import { visiblePost } from "#/server/authorization/workspace.ts";
import { openWorkspace } from "#/server/context.ts";
import { authorProfiles } from "#/server/people.ts";

export const knowledgeQuery = z.object({
	organizationId: workspaceId,
	filesOnly: z.boolean().optional(),
	term: z.string().trim().max(120).optional(),
	tagKind: conceptKind.optional(),
	concept: z
		.object({ kind: conceptKind, key: z.string().trim().min(1).max(120) })
		.optional(),
	channelId: channelId.optional(),
	personId: z.string().min(1).max(128).optional(),
	threadId: postId.optional(),
	before: postId.optional(),
});

// Return an evidence-backed neighborhood, never an unfiltered directory of
// entities. Each result is a post with typed links to its author, channel,
// parent, thread and concepts. The same query can serve a future agent tool.
export const searchKnowledge = createServerFn({ method: "POST" })
	.validator(knowledgeQuery)
	.handler(async ({ data }) => {
		const scope = await openWorkspace(data.organizationId);
		const { workspace, db } = scope;
		const { term, concept, threadId } = data;
		// Resolve only this workspace's membership. Historical @mentions use
		// membership IDs and can still be explored after someone has left.
		const member = data.personId
			? await scope.core
					.select({ userId: organizationMember.userId })
					.from(organizationMember)
					.where(
						and(
							eq(organizationMember.organizationId, workspace.id),
							eq(organizationMember.id, data.personId),
						),
					)
					.get()
			: undefined;
		const matches = await db
			.select({
				id: post.id,
				body: post.body,
				attachments: post.attachments,
				mentions: post.mentions,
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
					ne(post.authorId, ""),
					data.filesOnly ? sql`${post.attachments} <> '[]'` : undefined,
					data.before ? sql`${post.id} < ${data.before}` : undefined,
					data.channelId ? eq(post.channelId, data.channelId) : undefined,
					data.tagKind
						? inArray(
								post.id,
								db
									.select({ id: postConcept.postId })
									.from(postConcept)
									.where(eq(postConcept.kind, data.tagKind)),
							)
						: undefined,
					data.personId
						? or(
								member ? eq(post.authorId, member.userId) : undefined,
								sql`exists (select 1 from json_each(${post.mentions}) where value ->> 'memberId' = ${data.personId})`,
							)
						: undefined,
					threadId
						? or(eq(post.id, threadId), eq(post.rootId, threadId))
						: undefined,
					term
						? or(
								sql`instr(lower(${post.body}), lower(${term})) > 0`,
								sql`exists (select 1 from json_each(${post.attachments}) where instr(lower(value ->> 'name'),lower(${term})) > 0)`,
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
			authorProfiles(scope, page),
		]);
		const sources = page.map(
			({ id, rootId, authorId, authorName, parentId, channel, ...source }) => {
				const author = authors.get(authorId);
				const threadId = postId.parse(rootId ?? id);
				return {
					...source,
					body:
						source.body ||
						source.attachments.map((file) => file.name).join(", "),
					taggedPeople: source.mentions,
					id: postId.parse(id),
					threadId,
					replyTo: postId.nullable().parse(parentId),
					inChannel: { ...channel, id: channelId.parse(channel.id) },
					authoredBy: author ?? { memberId: null, name: authorName },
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

export type KnowledgeSource = Awaited<
	ReturnType<typeof searchKnowledge>
>["sources"][number];
type Filters = Omit<
	z.infer<typeof knowledgeQuery>,
	"organizationId" | "before"
>;
const firstPage: PostId | undefined = undefined;

export function knowledgeOptions(workspace: Workspace, filters: Filters) {
	return infiniteQueryOptions({
		queryKey: [
			...workspaceKeys(workspace.user.id, workspace.id).knowledge,
			filters,
		],
		queryFn: ({ pageParam }) =>
			searchKnowledge({
				data: { ...filters, organizationId: workspace.id, before: pageParam },
			}),
		initialPageParam: firstPage,
		getNextPageParam: (page) => page.before,
		gcTime: 0,
	});
}
