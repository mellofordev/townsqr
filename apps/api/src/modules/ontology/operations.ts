import type { ContractInputs } from "@townsqr/contract/contract";
import type { WorkspaceScope } from "#/engine/scope.ts";
import {
	catchUp,
	context,
	markSeen,
	neighborhood,
	search,
	triage,
} from "#/modules/ontology/retrieve.ts";

type Inputs = ContractInputs["ontology"];

export const ontologyOperations = {
	search,
	context,
	catchUp,
	markSeen,
	node: (scope: WorkspaceScope, input: Inputs["node"]) =>
		neighborhood(scope, input.nodeId),
	triage: (scope: WorkspaceScope, input: Inputs["triage"]) =>
		triage(scope, input.nodeId),
};
