import type { WorkspaceScope } from "#/engine/scope.ts";
import { agentOperations } from "#/modules/agents/operations.ts";
import { channelOperations } from "#/modules/channels/operations.ts";
import { dmOperations } from "#/modules/dms/operations.ts";
import { emojiOperations } from "#/modules/emoji/operations.ts";
import { memberOperations } from "#/modules/members/operations.ts";
import { notificationOperations } from "#/modules/notifications/operations.ts";
import { postOperations } from "#/modules/posts/operations.ts";
import { sessionOperations } from "#/modules/sessions/operations.ts";
import { townOperations } from "#/modules/town/operations.ts";
import { workspaceOperations } from "#/modules/workspaces/operations.ts";

// Everything that reads or writes a workspace's own tables runs inside its
// object. Procedures in the Worker call these by name.
const modules = {
	agents: agentOperations,
	channels: channelOperations,
	dms: dmOperations,
	emoji: emojiOperations,
	members: memberOperations,
	notifications: notificationOperations,
	posts: postOperations,
	sessions: sessionOperations,
	town: townOperations,
	workspaces: workspaceOperations,
};

type Modules = typeof modules;
type Operation = (scope: WorkspaceScope, input: never) => unknown;

export type OperationName = {
	[M in keyof Modules]: `${M}.${keyof Modules[M] & string}`;
}[keyof Modules];

type Resolve<N extends OperationName> =
	N extends `${infer M extends keyof Modules}.${infer K}`
		? Modules[M][K & keyof Modules[M]]
		: never;

export type OperationInput<N extends OperationName> =
	Resolve<N> extends (scope: WorkspaceScope, input: infer I) => unknown
		? I
		: never;

export type OperationOutput<N extends OperationName> =
	Resolve<N> extends (...args: never[]) => infer Output
		? Awaited<Output>
		: never;

export function operation(name: OperationName): Operation | undefined {
	const [module, key] = name.split(".");
	const operations: Record<string, Operation> | undefined =
		modules[module as keyof Modules];
	return key ? operations?.[key] : undefined;
}
