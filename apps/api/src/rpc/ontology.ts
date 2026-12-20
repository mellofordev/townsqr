import { openWorkspace } from "#/server/context.ts";
import {
	catchUp,
	context,
	markSeen,
	neighborhood,
	search,
	triage,
} from "#/server/ontology/retrieve.ts";
import { os } from "./base.ts";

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
