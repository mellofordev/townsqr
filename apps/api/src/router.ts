import { os } from "#/core/procedure.ts";
import { account, session } from "#/modules/account/procedures.ts";
import { channels } from "#/modules/channels/procedures.ts";
import { dms } from "#/modules/dms/procedures.ts";
import { members } from "#/modules/members/procedures.ts";
import { ontology } from "#/modules/ontology/procedures.ts";
import { posts } from "#/modules/posts/procedures.ts";
import { realtime } from "#/modules/realtime/procedures.ts";
import { workspaces } from "#/modules/workspaces/procedures.ts";

export const router = os.router({
	session,
	account,
	workspaces,
	members,
	channels,
	posts,
	dms,
	ontology,
	realtime,
});
