import { useQueryClient } from "@tanstack/react-query";
import {
	createFileRoute,
	Link,
	Navigate,
	redirect,
} from "@tanstack/react-router";
import { z } from "zod";
import { DeleteAction } from "#/components/delete-menu.tsx";
import { ChannelAccess } from "#/components/settings/channel-access.tsx";
import {
	SettingsGroup,
	SettingsLayout,
	SettingsRow,
	settingsTabClass,
} from "#/components/settings/layout.tsx";
import { NameForm } from "#/components/settings/name-form.tsx";
import { renameChannel } from "#/functions/channels.ts";
import { channelAccessOptions } from "#/store/access.ts";
import { invalidateWorkspace, useWorkspace } from "#/store/workspace.ts";

export const Route = createFileRoute(
	"/_workspace/settings/channels/$channelId",
)({
	validateSearch: z.object({
		tab: z.literal("access").optional().catch(undefined),
	}),
	loaderDeps: ({ search }) => ({ tab: search.tab }),
	loader: async ({ context, params, deps }) => {
		const { workspace } = context;
		const channel = workspace.channels.find(
			(item) => item.id === params.channelId,
		);
		if (!workspace.canManageWorkspace || !channel) throw redirect({ to: "/" });
		if (deps.tab === "access") {
			await context.queryClient.prefetchQuery(
				channelAccessOptions(workspace, channel),
			);
		}
	},
	component: ChannelSettings,
	head: () => ({ meta: [{ title: "Channel settings | TownSqr" }] }),
});

function ChannelSettings() {
	const workspace = useWorkspace();
	const params = Route.useParams();
	const { tab } = Route.useSearch();
	const client = useQueryClient();
	const channel = workspace.channels.find(
		(item) => item.id === params.channelId,
	);
	if (!workspace.canManageWorkspace || !channel)
		return <Navigate to="/" replace />;

	return (
		<SettingsLayout title={`#${channel.name}`} channel={channel}>
			<nav
				aria-label="Channel settings"
				className="mb-6 flex gap-6 border-b px-4"
			>
				{([undefined, "access"] as const).map((key) => (
					<Link
						key={key ?? "general"}
						to="/settings/channels/$channelId"
						params={params}
						search={{ tab: key }}
						replace
						activeOptions={{ exact: true }}
						className={settingsTabClass}
					>
						{key ? "Access" : "General"}
					</Link>
				))}
			</nav>
			{tab === "access" ? (
				<ChannelAccess
					key={channel.id}
					workspace={workspace}
					channel={channel}
				/>
			) : (
				<div key={channel.id}>
					<SettingsGroup>
						<NameForm
							kind="channel"
							value={channel.name}
							onSave={async (name) => {
								await renameChannel({
									data: {
										organizationId: workspace.id,
										channelId: channel.id,
										name,
									},
								});
								await invalidateWorkspace(client, workspace);
							}}
						/>
					</SettingsGroup>
					<section className="mt-10">
						<h2 className="mb-3 px-4 text-body font-semibold">Danger zone</h2>
						<SettingsGroup>
							<SettingsRow
								title="Delete this channel"
								description="Permanently delete all posts, comments and reactions in this channel."
							>
								<DeleteAction
									workspace={workspace}
									target={{ kind: "channel", channel }}
								/>
							</SettingsRow>
						</SettingsGroup>
					</section>
				</div>
			)}
		</SettingsLayout>
	);
}
