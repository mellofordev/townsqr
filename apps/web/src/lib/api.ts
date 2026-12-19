import { createApi, realtimeUrl } from "@townsqr/client/api";
import type { ChannelId, WorkspaceId } from "@townsqr/contract/model";

export const api = createApi({ baseUrl: window.location.origin });

export async function connectRealtime(target: {
	organizationId: WorkspaceId;
	channelId: ChannelId | null;
}) {
	const { ticket } = await api.realtime.ticket(target);
	return realtimeUrl(window.location.origin, ticket);
}
