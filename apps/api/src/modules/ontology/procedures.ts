import { os } from "#/core/procedure.ts";
import {
	catchUp,
	context,
	markSeen,
	neighborhood,
	search,
	triage,
} from "#/modules/ontology/retrieve.ts";
import { openWorkspace } from "#/modules/workspaces/membership.ts";

export const ontology = {
	search: os.ontology.search.handler(async ({ input, context: { ctx } }) =>
		search(await openWorkspace(ctx, input.organizationId), input),
	),
	node: os.ontology.node.handler(async ({ input, context: { ctx } }) =>
		neighborhood(await openWorkspace(ctx, input.organizationId), input.nodeId),
	),
	context: os.ontology.context.handler(async ({ input, context: { ctx } }) =>
		context(await openWorkspace(ctx, input.organizationId), input),
	),
	triage: os.ontology.triage.handler(async ({ input, context: { ctx } }) =>
		triage(await openWorkspace(ctx, input.organizationId), input.nodeId),
	),
	catchUp: os.ontology.catchUp.handler(async ({ input, context: { ctx } }) =>
		catchUp(await openWorkspace(ctx, input.organizationId)),
	),
	markSeen: os.ontology.markSeen.handler(async ({ input, context: { ctx } }) =>
		markSeen(await openWorkspace(ctx, input.organizationId)),
	),
};
