import { z } from "zod";
import { sessionId } from "./sessions.ts";

// What the desktop app offers the web page inside it. Folders are only ever
// picked by hand, and the page can choose between those.
export const project = z.object({ path: z.string(), name: z.string() });
export type Project = z.infer<typeof project>;

// "auto" lets the agent's own product check risky actions. "full" does not.
export const accessLevels = ["auto", "full"] as const;
export const sessionSetup = z.object({
	project: z.string().nullable(),
	access: z.enum(accessLevels),
});
export type SessionSetup = z.infer<typeof sessionSetup>;
export const savedSetup = z.tuple([sessionId, sessionSetup]);

export type ProjectStatus = { branch: string | null; changes: number };

export type DesktopBridge = {
	agentFolder: (agentId: string) => Promise<string | null>;
	chooseAgentFolder: (agentId: string) => Promise<string | null>;
	clearAgentFolder: (agentId: string) => Promise<void>;
	projects: () => Promise<Project[]>;
	addProject: () => Promise<Project | null>;
	projectStatus: (path: string) => Promise<ProjectStatus | null>;
	// Without an ID, what a new session starts with.
	sessionSetup: (sessionId: string | null) => Promise<SessionSetup>;
	saveSessionSetup: (sessionId: string, setup: SessionSetup) => Promise<void>;
	caffeine: () => Promise<boolean>;
	setCaffeine: (on: boolean) => Promise<void>;
	onCaffeine: (listener: (on: boolean) => void) => () => void;
};
