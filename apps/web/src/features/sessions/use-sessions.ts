import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { myAgentOptions } from "@townsqr/client/agents";
import { sessionsOptions } from "@townsqr/client/sessions";
import type { SessionSetup } from "@townsqr/contract/desktop";
import type { Workspace } from "@townsqr/contract/workspace";
import { useEffect } from "react";
import { toast } from "sonner";
import { runsHere } from "#/features/agents/runs-here.ts";
import { api } from "#/lib/api.ts";

export function useSessions(workspace: Workspace) {
	return useQuery(sessionsOptions(api, workspace));
}

export function useSessionActivity(workspace: Workspace) {
	const { data = [] } = useSessions(workspace);
	return {
		unread: data.filter((session) => session.unread).length,
		working: data.some((session) => session.state === "working"),
	};
}

// The signed-in person's agents that can work on a computer.
export function useWorkers(workspace: Workspace) {
	const agents = useQuery(myAgentOptions(api, workspace));
	return {
		isPending: agents.isPending,
		agents: (agents.data ?? []).filter(({ agent }) => runsHere(agent.kind)),
	};
}

export type Worker = ReturnType<typeof useWorkers>["agents"][number];

const projectsKey = ["desktop", "projects"];

// The folders on this computer. Empty in a browser.
export function useProjects() {
	const client = useQueryClient();
	const desktop = window.townsqrDesktop;
	const projects = useQuery({
		queryKey: projectsKey,
		queryFn: () => desktop?.projects() ?? [],
		enabled: Boolean(desktop),
	});
	const add = useMutation({
		mutationFn: async () => (await desktop?.addProject()) ?? null,
		onSuccess: () => client.invalidateQueries({ queryKey: projectsKey }),
		onError: () => toast.error("Could not add that folder. Try again."),
	});
	return { projects: projects.data ?? [], add: add.mutateAsync };
}

const defaults: SessionSetup = { project: null, access: "auto" };

// Where one session works and how freely. Null is the next new session.
export function useSessionSetup(sessionId: string | null) {
	const client = useQueryClient();
	const desktop = window.townsqrDesktop;
	const queryKey = ["desktop", "setup", sessionId];
	const setup = useQuery({
		queryKey,
		queryFn: () => desktop?.sessionSetup(sessionId) ?? defaults,
		enabled: Boolean(desktop),
	});
	return {
		ready: !desktop || setup.isSuccess,
		setup: setup.data ?? defaults,
		change(next: SessionSetup) {
			client.setQueryData(queryKey, next);
			if (!sessionId) return;
			void desktop?.saveSessionSetup(sessionId, next).catch(() => {
				toast.error("Could not change this session. Try again.");
				void client.invalidateQueries({ queryKey });
			});
		},
	};
}

export function useProjectStatus(path: string | null, working: boolean) {
	const desktop = window.townsqrDesktop;
	return useQuery({
		queryKey: ["desktop", "status", path],
		queryFn: () => (path && desktop?.projectStatus(path)) || null,
		enabled: Boolean(desktop && path),
		refetchInterval: working ? 10_000 : false,
		refetchOnWindowFocus: true,
		staleTime: 2000,
	}).data;
}

const caffeineKey = ["desktop", "caffeine"];

export function useCaffeine() {
	const client = useQueryClient();
	const desktop = window.townsqrDesktop;
	const { data: on = false } = useQuery({
		queryKey: caffeineKey,
		queryFn: () => desktop?.caffeine() ?? false,
		enabled: Boolean(desktop),
	});
	// The app's own menu can change it too.
	useEffect(
		() =>
			window.townsqrDesktop?.onCaffeine((next) =>
				client.setQueryData(caffeineKey, next),
			),
		[client],
	);
	return {
		available: Boolean(desktop),
		on,
		toggle: () =>
			void desktop
				?.setCaffeine(!on)
				.catch(() => toast.error("Could not change caffeine mode.")),
	};
}
