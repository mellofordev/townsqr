import { os } from "#/core/procedure.ts";
import { account, session } from "#/modules/account/procedures.ts";
import { agents } from "#/modules/agents/procedures.ts";
import { channels } from "#/modules/channels/procedures.ts";
import { dms } from "#/modules/dms/procedures.ts";
import { emoji } from "#/modules/emoji/procedures.ts";
import { members } from "#/modules/members/procedures.ts";
import { notifications } from "#/modules/notifications/procedures.ts";
import { ontology } from "#/modules/ontology/procedures.ts";
import { posts } from "#/modules/posts/procedures.ts";
import { realtime } from "#/modules/realtime/procedures.ts";
import { town } from "#/modules/town/procedures.ts";
import { workspaces } from "#/modules/workspaces/procedures.ts";

export const router = os.router({
	session,
	account,
	workspaces,
	members,
	agents,
	channels,
	emoji,
	posts,
	dms,
	ontology,
	notifications,
	town,
	realtime,
});
