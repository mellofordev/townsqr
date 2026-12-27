import type { ContractInputs } from "@townsqr/contract/contract";
import type { WorkspaceScope } from "#/engine/scope.ts";
import {
	catchUp,
	connections,
	context,
	markSeen,
	search,
} from "#/modules/ontology/retrieve.ts";

type Inputs = ContractInputs["ontology"];

export const ontologyOperations = {
	search,
	context,
	catchUp,
	markSeen,
	node: (scope: WorkspaceScope, input: Inputs["node"]) =>
		connections(scope, input.nodeId),
};
