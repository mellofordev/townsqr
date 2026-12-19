import { os } from "./base.ts";
import { channels } from "./channels.ts";
import { dms } from "./dms.ts";
import { knowledge } from "./knowledge.ts";
import { members } from "./members.ts";
import { posts } from "./posts.ts";
import { realtime } from "./realtime.ts";
import { account, session } from "./session.ts";
import { workspaces } from "./workspaces.ts";

export const router = os.router({
	session,
	account,
	workspaces,
	members,
	channels,
	posts,
	dms,
	knowledge,
	realtime,
});
