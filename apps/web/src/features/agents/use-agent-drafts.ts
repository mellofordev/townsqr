import { useMutation, useQueryClient } from "@tanstack/react-query";
import { invalidateAgents } from "@townsqr/client/agents";
import {
	type AgentKind,
	agentName,
	agentProducts,
	isProductName,
} from "@townsqr/contract/agents";
import { hasErrorCode } from "@townsqr/contract/errors";
import type { Workspace } from "@townsqr/contract/workspace";
import { useEffect, useRef, useState } from "react";
import { api } from "#/lib/api.ts";

export type AgentDraft = {
	id: number;
	kind: AgentKind;
	name: string;
	photo?: Photo;
	error?: string;
};

export type Photo = { file: File; url: string };

// Previews a picked photo, and releases the previews with the form.
export function usePhotoPreviews() {
	const urls = useRef(new Set<string>());
	useEffect(() => {
		const created = urls.current;
		return () => {
			for (const url of created) URL.revokeObjectURL(url);
			created.clear();
		};
	}, []);
	return (file: File): Photo => {
		const url = URL.createObjectURL(file);
		urls.current.add(url);
		return { file, url };
	};
}

export function nameProblem(name: string, kind: AgentKind) {
	if (isProductName(name))
		return `Give it a name of its own, so it isn’t mistaken for another ${agentProducts[kind]}.`;
	return agentName.safeParse(name).success
		? undefined
		: "Use 2–40 characters for the name.";
}

export function saveProblem(error: unknown, name: string) {
	return hasErrorCode(error, "AGENT_NAME_TAKEN")
		? `“${name.trim()}” is already taken in this workspace.`
		: "Could not save this agent. Try again.";
}

export function useAgentDrafts(workspace: Workspace, onAdded?: () => void) {
	const client = useQueryClient();
	const nextId = useRef(0);
	const preview = usePhotoPreviews();
	const [drafts, setDrafts] = useState<AgentDraft[]>([]);
	const save = useMutation({
		mutationFn: async (items: AgentDraft[]) => {
			const failed: AgentDraft[] = [];
			// One at a time, so two drafts with the same name resolve in order.
			for (const draft of items)
				try {
					await api.agents.create({
						organizationId: workspace.id,
						kind: draft.kind,
						name: draft.name,
						photo: draft.photo?.file,
					});
				} catch (error) {
					failed.push({ ...draft, error: saveProblem(error, draft.name) });
				}
			if (failed.length < items.length)
				await invalidateAgents(client, workspace);
			return failed;
		},
		onSuccess: (failed) => {
			setDrafts(failed);
			if (!failed.length) onAdded?.();
		},
	});
	return {
		drafts,
		saving: save.isPending,
		add(kind: AgentKind) {
			const id = nextId.current++;
			setDrafts((items) => [...items, { id, kind, name: "" }]);
		},
		edit(id: number, change: { name: string } | { photo: File | null }) {
			const next =
				"name" in change
					? { name: change.name, error: undefined }
					: { photo: change.photo ? preview(change.photo) : undefined };
			setDrafts((items) =>
				items.map((item) => (item.id === id ? { ...item, ...next } : item)),
			);
		},
		discard(id: number) {
			setDrafts((items) => items.filter((item) => item.id !== id));
		},
		submit() {
			if (save.isPending) return;
			const checked = drafts.map((draft) => ({
				...draft,
				error: nameProblem(draft.name, draft.kind),
			}));
			if (checked.some((draft) => draft.error)) setDrafts(checked);
			else save.mutate(checked);
		},
	};
}
