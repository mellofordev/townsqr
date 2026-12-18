import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { sendDirectMessage } from "#/functions/direct-messages.ts";
import { refreshDirectMessages } from "#/store/query-keys.ts";
import type { DirectMessageInput } from "#/types/direct-messages.ts";
import type { Workspace } from "#/types/workspace.ts";

type Draft = {
	body: string;
	pending?: boolean;
	retryId?: string;
};

// Keep unsent text in memory for the lifetime of this workspace's inbox.
// An acknowledgement always clears the original draft, even after navigation.
export function useDirectDraft(workspace: Workspace, peerId: string | null) {
	const client = useQueryClient();
	const [drafts, setDrafts] = useState(new Map<string | null, Draft>());
	function update(peerId: string | null, draft: Draft) {
		setDrafts((current) => new Map(current).set(peerId, draft));
	}
	const send = useMutation({
		gcTime: 0,
		mutationFn: (message: Omit<DirectMessageInput, "organizationId">) =>
			sendDirectMessage({ data: { organizationId: workspace.id, ...message } }),
		onSuccess: (_, { peerId }) => {
			update(peerId, { body: "" });
			toast.dismiss(`send-dm-${peerId}`);
			void refreshDirectMessages(client, workspace.user.id, workspace.id);
		},
		onError: (_, { peerId, body, clientId }) => {
			update(peerId, { body, retryId: clientId });
			toast.error("Couldn’t send. Try sending again.", {
				id: `send-dm-${peerId}`,
			});
		},
	});
	const { body, pending, retryId } = drafts.get(peerId) ?? { body: "" };
	return {
		body,
		pending,
		edit: (text: string) => update(peerId, { body: text }),
		submit() {
			if (pending || !body.trim()) return;
			update(peerId, { body, pending: true });
			send.mutate({ peerId, body, clientId: retryId ?? crypto.randomUUID() });
		},
	};
}
