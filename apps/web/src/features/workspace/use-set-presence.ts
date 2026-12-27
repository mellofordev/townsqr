import { useMutation, useQueryClient } from "@tanstack/react-query";
import { refreshDirectMessages, userKeys } from "@townsqr/client/query-keys";
import type { PresenceChange } from "@townsqr/contract/presence";
import type { Workspace } from "@townsqr/contract/workspace";
import { toast } from "sonner";
import { api } from "#/lib/api.ts";
import { useWorkspace } from "#/store/workspace.ts";

export function useSetPresence() {
	const workspace = useWorkspace();
	const client = useQueryClient();
	const userId = workspace.user.id;
	return useMutation({
		mutationFn: (change: PresenceChange) => api.account.setPresence(change),
		onSuccess: (presence) => {
			client.setQueriesData<Workspace>(
				{ queryKey: [...userKeys(userId).workspace, "summary"] },
				(data) => data && { ...data, user: { ...data.user, presence } },
			);
			void refreshDirectMessages(client, userId, workspace.id);
		},
		onError: () => {
			toast.error("Could not update your status. Try again.", {
				id: "presence",
			});
		},
	});
}
