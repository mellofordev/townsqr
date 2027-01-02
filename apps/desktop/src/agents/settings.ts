import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import {
	type Project,
	type SessionSetup,
	sessionSetup,
} from "@townsqr/contract/desktop";
import { z } from "zod";

const savedSession = z.object({
	id: z.string(),
	folder: z.string(),
	// The last message the agent has read in that session.
	seen: z.string(),
	at: z.number(),
});
const settings = z.object({
	run: z.boolean().catch(true),
	caffeine: z.boolean().catch(false),
	folders: z.record(z.string(), z.string()).catch({}),
	sessions: z.record(z.string(), savedSession).catch({}),
	// Folders their owner picked, newest first.
	projects: z.array(z.string()).catch([]),
	setups: z
		.record(z.string(), sessionSetup.extend({ at: z.number() }))
		.catch({}),
	access: sessionSetup.shape.access.catch("auto"),
});
type Settings = z.infer<typeof settings>;
type SavedSession = Omit<z.infer<typeof savedSession>, "at">;

// What one agent keeps on this computer for one conversation.
export type AgentMemory = {
	// The project its owner chose, or null.
	folder: string | null;
	// Where it works without one.
	home: string;
	access: SessionSetup["access"];
	session: (folder: string) => SavedSession | undefined;
	keep: (session: SavedSession) => void;
};

const maxSessions = 300;
const maxProjects = 30;

function newest<T extends { at: number }>(entries: Record<string, T>) {
	return Object.fromEntries(
		Object.entries(entries)
			.sort(([, a], [, b]) => b.at - a.at)
			.slice(0, maxSessions),
	);
}

export const projectOf = (path: string): Project => ({
	path,
	name: basename(path) || path,
});

// Folders and sessions belong to this computer. Only a project's name is ever
// sent anywhere.
export function openSettings(root: string) {
	const file = join(root, "agents.json");
	let current: Settings;
	try {
		current = settings.parse(JSON.parse(readFileSync(file, "utf8")));
	} catch {
		current = settings.parse({});
	}
	function save(change: Partial<Settings>) {
		current = { ...current, ...change };
		mkdirSync(root, { recursive: true });
		writeFileSync(file, JSON.stringify(current), { mode: 0o600 });
	}
	const folderOf = (agentId: string) => current.folders[agentId] ?? null;
	const projects = () => [
		...new Set([...current.projects, ...Object.values(current.folders)]),
	];
	return {
		isOn: () => current.run,
		turn: (run: boolean) => save({ run }),
		isCaffeinated: () => current.caffeine,
		caffeinate: (caffeine: boolean) => save({ caffeine }),
		folder: folderOf,
		setFolder(agentId: string, folder: string | null) {
			const { [agentId]: _, ...others } = current.folders;
			save({ folders: folder ? { ...others, [agentId]: folder } : others });
		},
		projects,
		addProject(path: string) {
			save({
				projects: [
					path,
					...current.projects.filter((other) => other !== path),
				].slice(0, maxProjects),
			});
		},
		setup(sessionId: string | null): SessionSetup {
			const saved = sessionId ? current.setups[sessionId] : undefined;
			if (saved) return { project: saved.project, access: saved.access };
			return {
				project: sessionId ? null : (current.projects[0] ?? null),
				access: current.access,
			};
		},
		setSetup(sessionId: string, { project, access }: SessionSetup) {
			if (project && !projects().includes(project))
				throw new Error("This folder was not picked on this computer.");
			save({
				access,
				projects: project
					? [project, ...current.projects.filter((path) => path !== project)]
					: current.projects,
				setups: newest({
					...current.setups,
					[sessionId]: { project, access, at: Date.now() },
				}),
			});
		},
		memory(agentId: string, conversation: string): AgentMemory {
			const key = `${agentId}:${conversation}`;
			const setup = current.setups[conversation];
			return {
				folder: setup?.project ?? folderOf(agentId),
				home: join(root, "agents", basename(agentId)),
				access: setup?.access ?? "auto",
				session(folder) {
					const saved = current.sessions[key];
					return saved?.folder === folder ? saved : undefined;
				},
				keep: (next) =>
					save({
						sessions: newest({
							...current.sessions,
							[key]: { ...next, at: Date.now() },
						}),
					}),
			};
		},
	};
}
