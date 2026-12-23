import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	directMessageOptions,
	olderMessages,
} from "@townsqr/client/direct-messages";
import type { MessageId } from "@townsqr/contract/model";
import type { Workspace } from "@townsqr/contract/workspace";
import { toast } from "sonner";
import { api } from "#/lib/api.ts";

export function useDirectHistory(workspace: Workspace, peerId: string | null) {
	const client = useQueryClient();
	const options = directMessageOptions(api, workspace, peerId);
	const history = useQuery(options);
	const earlier = useMutation({
		gcTime: 0,
		onError: () => {
			toast.error("Could not load earlier messages. Try again.", {
				id: "earlier-messages",
			});
		},
		mutationFn: (cursor: MessageId) =>
			olderMessages(api, workspace, peerId, cursor),
		onSuccess(page, cursor) {
			// An incoming message or a reconnection can race the older page.
			client.setQueryData(options.queryKey, (current) => {
				if (!current || current.before !== cursor) return current;
				return {
					before: page.before,
					messages: [...page.messages, ...current.messages],
				};
			});
		},
	});
	return { history, earlier };
}
