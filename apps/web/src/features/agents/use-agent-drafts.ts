import { useMutation, useQueryClient } from "@tanstack/react-query";
import { invalidateAgents } from "@townsqr/client/agents";
import {
	type AgentKind,
	type AgentProfile,
	agentName,
	agentProducts,
	isProductName,
} from "@townsqr/contract/agents";
import { hasErrorCode } from "@townsqr/contract/errors";
import type { Person, Workspace } from "@townsqr/contract/workspace";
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

const isBlank = (draft: AgentDraft) => !draft.name.trim() && !draft.photo;

type Added = (Person & { agent: AgentProfile })[];

// One product is open at a time, with one of its agents being edited. An
// untouched draft stays behind when its product closes, and is never saved.
export function useAgentDrafts(
	workspace: Workspace,
	{ added = [], onAdded }: { added?: Added; onAdded?: () => void } = {},
) {
	const client = useQueryClient();
	const nextId = useRef(0);
	const preview = usePhotoPreviews();
	const [drafts, setDrafts] = useState<AgentDraft[]>([]);
	const [openKind, setOpenKind] = useState<AgentKind | null>(null);
	const [active, setActive] = useState<Partial<Record<AgentKind, number>>>({});

	function start(kind: AgentKind) {
		const unused = drafts.find((item) => item.kind === kind && isBlank(item));
		const id = unused?.id ?? nextId.current++;
		if (!unused) setDrafts([...drafts, { id, kind, name: "" }]);
		setActive({ ...active, [kind]: id });
	}
	function showProblems(items: AgentDraft[]) {
		setDrafts(items);
		const first = items.find((draft) => draft.error);
		setOpenKind(first?.kind ?? null);
		if (first) setActive({ ...active, [first.kind]: first.id });
	}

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
			showProblems(failed);
			if (!failed.length) onAdded?.();
		},
	});
	const ready = drafts.filter((draft) => !isBlank(draft));
	return {
		added,
		drafts,
		ready,
		openKind,
		active,
		saving: save.isPending,
		start,
		toggle(kind: AgentKind) {
			if (openKind === kind) return setOpenKind(null);
			setOpenKind(kind);
			if (
				![...ready, ...added.map(({ agent }) => agent)].some(
					(item) => item.kind === kind,
				)
			)
				start(kind);
		},
		select(draft: AgentDraft) {
			setActive({ ...active, [draft.kind]: draft.id });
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
		discard({ id, kind }: AgentDraft) {
			const others =
				ready.some((item) => item.kind === kind && item.id !== id) ||
				added.some((person) => person.agent.kind === kind);
			if (others) return setDrafts(drafts.filter((item) => item.id !== id));
			// Emptied instead of removed, so the field is there while it closes.
			setDrafts(
				drafts.map((item) => (item.id === id ? { id, kind, name: "" } : item)),
			);
			setOpenKind(null);
		},
		submit() {
			if (save.isPending || !ready.length) return;
			const checked = ready.map((draft) => ({
				...draft,
				error: nameProblem(draft.name, draft.kind),
			}));
			if (checked.some((draft) => draft.error)) showProblems(checked);
			else save.mutate(checked);
		},
	};
}
