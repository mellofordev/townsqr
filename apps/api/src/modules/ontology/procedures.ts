import { os } from "#/core/procedure.ts";
import { runInWorkspace } from "#/engine/client.ts";

export const ontology = {
	search: os.ontology.search.handler(({ input, context: { ctx } }) =>
		runInWorkspace(ctx, "ontology.search", input),
	),
	node: os.ontology.node.handler(({ input, context: { ctx } }) =>
		runInWorkspace(ctx, "ontology.node", input),
	),
	context: os.ontology.context.handler(({ input, context: { ctx } }) =>
		runInWorkspace(ctx, "ontology.context", input),
	),
	triage: os.ontology.triage.handler(({ input, context: { ctx } }) =>
		runInWorkspace(ctx, "ontology.triage", input),
	),
	catchUp: os.ontology.catchUp.handler(({ input, context: { ctx } }) =>
		runInWorkspace(ctx, "ontology.catchUp", input),
	),
	markSeen: os.ontology.markSeen.handler(({ input, context: { ctx } }) =>
		runInWorkspace(ctx, "ontology.markSeen", input),
	),
};
