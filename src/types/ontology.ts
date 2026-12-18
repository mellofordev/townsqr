import { z } from "zod";

// A concept is identified by (workspace, kind, key). Labels are local to each
// source so even the spelling of a private reference stays private.
export const kinds = ["project", "team", "decision", "topic"] as const;
export const conceptKind = z.enum(kinds);
export type Concept = {
	kind: (typeof kinds)[number];
	key: string;
	label: string;
};
