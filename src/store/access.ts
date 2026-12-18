import {
	queryOptions,
	useMutation,
	useMutationState,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import {
	getChannelAccess,
	setChannelMemberAccess,
	updateChannelAccess,
} from "#/functions/channel-access.ts";
import { getWorkspaceAccess } from "#/functions/workspace-admin.ts";
import { mutationToast } from "#/lib/mutation-toast.ts";
import { workspaceKeys } from "#/store/query-keys.ts";
import { invalidateWorkspace } from "#/store/workspace.ts";
import type {
	ChannelAccessChange,
	GrantChange,
	WorkspaceMember,
} from "#/types/access.ts";
import type { Channel, Workspace } from "#/types/workspace.ts";

export function workspaceAccessOptions(workspace: Workspace) {
	return queryOptions({
		queryKey: workspaceKeys(workspace.user.id, workspace.id).workspaceAccess,
		queryFn: () =>
			getWorkspaceAccess({ data: { organizationId: workspace.id } }),
		gcTime: 0,
		retry: false,
		refetchInterval: 60_000,
	});
}

export type WorkspaceAccessAction = {
	success: string;
	run: () => Promise<void>;
};

export function useWorkspaceAccess(workspace: Workspace, onSaved: () => void) {
	const client = useQueryClient();
	const access = useQuery(workspaceAccessOptions(workspace));
	const change = useMutation({
		mutationFn: (action: WorkspaceAccessAction) => action.run(),
		...mutationToast<WorkspaceAccessAction>({
			loading: "Updating workspace access…",
			success: (action) => action.success,
			error:
				"Could not update workspace access. Check your permissions and try again.",
		}),
		onSuccess: async () => {
			await invalidateWorkspace(client, workspace);
			onSaved();
		},
		// A different manager may have already changed this setting.
		onError: () => void invalidateWorkspace(client, workspace),
	});
	return { access, change };
}

export function channelAccessOptions(workspace: Workspace, channel: Channel) {
	return queryOptions({
		queryKey: [
			...workspaceKeys(workspace.user.id, workspace.id).access,
			channel.id,
		],
		queryFn: () =>
			getChannelAccess({
				data: { organizationId: workspace.id, channelId: channel.id },
			}),
		gcTime: 0,
		retry: false,
	});
}

class VisibilityConflict extends Error {}

function useChannelQueries(workspace: Workspace, channel: Channel) {
	const client = useQueryClient();
	const options = channelAccessOptions(workspace, channel);
	function refresh() {
		return Promise.all([
			client.invalidateQueries({ queryKey: options.queryKey }),
			invalidateWorkspace(client, workspace),
		]);
	}
	async function update(change: ChannelAccessChange) {
		const result = await updateChannelAccess({
			data: { organizationId: workspace.id, channelId: channel.id, ...change },
		});
		if (result.status === "conflict") throw new VisibilityConflict();
	}
	return { client, options, refresh, update };
}

export function useChannelAccess(workspace: Workspace, channel: Channel) {
	const { options, refresh, update } = useChannelQueries(workspace, channel);
	const access = useQuery(options);
	const save = useMutation({
		mutationFn: update,
		...mutationToast<ChannelAccessChange>({
			loading: "Saving channel access…",
			success: "Channel access updated.",
			error: (error) =>
				error instanceof VisibilityConflict
					? "Channel visibility changed. Review access and try again."
					: "Could not save access. Try again.",
		}),
		onSuccess: refresh,
		onError: async (error) => {
			if (error instanceof VisibilityConflict) await refresh();
		},
	});
	return { access, save };
}

export function useChannelAccessRow(
	workspace: Workspace,
	channel: Channel,
	members: WorkspaceMember[],
) {
	const { client, options, refresh, update } = useChannelQueries(
		workspace,
		channel,
	);
	const target = { organizationId: workspace.id, channelId: channel.id };
	const key = options.queryKey;
	const visibility = useMutation({
		mutationFn: (restricted: boolean) => update({ restricted }),
		...mutationToast<boolean>({
			loading: `Updating access to #${channel.name}…`,
			success: (restricted) =>
				restricted
					? `#${channel.name} is now restricted.`
					: `Everyone can now access #${channel.name}.`,
			error: `Could not change access to #${channel.name}. Try again.`,
		}),
		onSuccess: refresh,
		onError: () => void refresh(),
	});
	const restricted = visibility.isPending
		? visibility.variables
		: channel.restricted;
	const pending = useMutationState({
		filters: { mutationKey: key, status: "pending" },
		select: (mutation) => mutation.state.variables as GrantChange,
	});
	const memberName = (id: string) =>
		members.find((member) => member.id === id)?.name ?? "Member";
	const grant = useMutation({
		mutationKey: key,
		mutationFn: (change: GrantChange) =>
			setChannelMemberAccess({ data: { ...target, ...change } }),
		...mutationToast<GrantChange>({
			getId: ({ memberId }) => `channel-access-${channel.id}-${memberId}`,
			loading: `Updating members of #${channel.name}…`,
			success: ({ granted, memberId }) =>
				granted
					? `${memberName(memberId)} added to #${channel.name}.`
					: `${memberName(memberId)} removed from #${channel.name}.`,
			error: (_, { memberId }) =>
				`Could not update access for ${memberName(memberId)} in #${channel.name}. Try again.`,
		}),
		onSuccess: async (_, { memberId, granted }) => {
			// Patch only the saved grant. Other checkboxes can save independently.
			const queryKey = workspaceAccessOptions(workspace).queryKey;
			const refreshing = client.isFetching({ queryKey });
			if (refreshing) await client.cancelQueries({ queryKey });
			client.setQueryData(
				queryKey,
				(current) =>
					current && {
						...current,
						members: current.members.map((m) => {
							if (m.id !== memberId) return m;
							const ids = new Set(m.channelIds);
							if (granted) ids.add(channel.id);
							else ids.delete(channel.id);
							return { ...m, channelIds: [...ids] };
						}),
					},
			);
			if (refreshing) void client.invalidateQueries({ queryKey });
			void client.invalidateQueries({ queryKey: key });
		},
		onError: () => void refresh(),
	});
	const pendingByMember = new Map(
		pending.map((change) => [change.memberId, change.granted]),
	);
	const selected = members.filter(
		(m) => pendingByMember.get(m.id) ?? m.channelIds.includes(channel.id),
	);
	return {
		restricted,
		visibility,
		pending: pendingByMember,
		selected,
		setGrant: grant.mutate,
	};
}
