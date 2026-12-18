import { infiniteQueryOptions } from "@tanstack/react-query";
import type { z } from "zod";
import { searchKnowledge } from "#/functions/knowledge.ts";
import { workspaceKeys } from "#/store/query-keys.ts";
import type { knowledgeQuery } from "#/types/knowledge.ts";
import type { PostId } from "#/types/model.ts";
import type { Workspace } from "#/types/workspace.ts";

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
