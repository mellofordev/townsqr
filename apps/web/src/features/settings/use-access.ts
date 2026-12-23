import {
	useMutation,
	useMutationState,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import {
	channelAccessOptions,
	workspaceAccessOptions,
} from "@townsqr/client/access";
import { invalidateWorkspace } from "@townsqr/client/workspace";
import type {
	ChannelAccessChange,
	GrantChange,
	WorkspaceMember,
} from "@townsqr/contract/access";
import { hasErrorCode } from "@townsqr/contract/errors";
import type { Channel, Workspace } from "@townsqr/contract/workspace";
import { toast } from "sonner";
import { api } from "#/lib/api.ts";

function isVisibilityConflict(error: unknown) {
	return hasErrorCode(error, "CHANNEL_ACCESS_CONFLICT");
}

export type WorkspaceAccessAction = {
	success: string;
	run: () => Promise<void>;
};

export function useWorkspaceAccess(workspace: Workspace, onSaved: () => void) {
	const client = useQueryClient();
	const access = useQuery(workspaceAccessOptions(api, workspace));
	const change = useMutation({
		mutationFn: (action: WorkspaceAccessAction) =>
			toast
				.promise(action.run(), {
					loading: "Updating workspace access…",
					success: action.success,
					error:
						"Could not update workspace access. Check your permissions and try again.",
				})
				.unwrap(),
		onSuccess: async () => {
			await invalidateWorkspace(client, workspace);
			onSaved();
		},
		// A different manager may have already changed this setting.
		onError: () => void invalidateWorkspace(client, workspace),
	});
	return { access, change };
}

function useChannelQueries(workspace: Workspace, channel: Channel) {
	const client = useQueryClient();
	const options = channelAccessOptions(api, workspace, channel);
	function refresh() {
		return Promise.all([
			client.invalidateQueries({ queryKey: options.queryKey }),
			invalidateWorkspace(client, workspace),
		]);
	}
	function update(change: ChannelAccessChange) {
		return api.channels.updateAccess({
			organizationId: workspace.id,
			channelId: channel.id,
			...change,
		});
	}
	return { client, options, refresh, update };
}

export function useChannelAccess(workspace: Workspace, channel: Channel) {
	const { options, refresh, update } = useChannelQueries(workspace, channel);
	const access = useQuery(options);
	const save = useMutation({
		mutationFn: (change: ChannelAccessChange) =>
			toast
				.promise(update(change), {
					loading: "Saving channel access…",
					success: "Channel access updated.",
					error: (error: unknown) =>
						isVisibilityConflict(error)
							? "Channel visibility changed. Review access and try again."
							: "Could not save access. Try again.",
				})
				.unwrap(),
		onSuccess: refresh,
		onError: async (error) => {
			if (isVisibilityConflict(error)) await refresh();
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
		mutationFn: (restricted: boolean) =>
			toast
				.promise(update({ restricted }), {
					loading: `Updating access to #${channel.name}…`,
					success: restricted
						? `#${channel.name} is now restricted.`
						: `Everyone can now access #${channel.name}.`,
					error: `Could not change access to #${channel.name}. Try again.`,
				})
				.unwrap(),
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
	const grant = useMutation({
		mutationKey: key,
		mutationFn: ({ memberId, granted }: GrantChange) => {
			const name =
				members.find((member) => member.id === memberId)?.name ?? "Member";
			return toast
				.promise(
					api.channels.setMemberAccess({ ...target, memberId, granted }),
					{
						loading: `Updating members of #${channel.name}…`,
						success: granted
							? `${name} added to #${channel.name}.`
							: `${name} removed from #${channel.name}.`,
						error: `Could not update access for ${name} in #${channel.name}. Try again.`,
					},
				)
				.unwrap();
		},
		onSuccess: async (_, { memberId, granted }) => {
			// Patch only the saved grant. Other checkboxes can save independently.
			const queryKey = workspaceAccessOptions(api, workspace).queryKey;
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
		(m) =>
			m.automatic ||
			(pendingByMember.get(m.id) ?? m.channelIds.includes(channel.id)),
	);
	return {
		restricted,
		visibility,
		pending: pendingByMember,
		selected,
		setGrant: grant.mutate,
	};
}
