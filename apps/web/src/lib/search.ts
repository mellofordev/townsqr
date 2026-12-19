import { inviteCode } from "@townsqr/contract/access";
import { z } from "zod";

// Sign-in keeps an invite only to continue to /join after authenticating.
export const inviteSearch = z
	.object({ inviteCode: inviteCode.optional() })
	.catch({});
