import { useQueryClient } from "@tanstack/react-query";
import {
	createFileRoute,
	Link,
	Navigate,
	redirect,
} from "@tanstack/react-router";
import { z } from "zod";
import { ChannelAccess } from "#/components/channel-access.tsx";
import { DeleteAction } from "#/components/delete-menu.tsx";
import {
	NameForm,
	SettingsGroup,
	SettingsPage,
	SettingsRow,
	useSettingsWorkspace,
} from "#/components/settings.tsx";
import { requireWorkspaceRoute } from "#/lib/route-guards.ts";
import { renameChannel, workspaceOptions } from "#/lib/workspace.ts";

export const Route = createFileRoute("/settings/channels/$channelId")({
	validateSearch: z.object({
		tab: z.literal("access").optional().catch(undefined),
	}),
	loader: async ({ context, params }) => {
		const { workspace } = await requireWorkspaceRoute({ context });
		if (
			!workspace.canManageWorkspace ||
			!workspace.channels.some((item) => item.id === params.channelId)
		) {
			throw redirect({ to: "/" });
		}
		return { workspace };
	},
	component: ChannelSettings,
	head: () => ({ meta: [{ title: "Channel settings | TownSqr" }] }),
});

function ChannelSettings() {
	const workspace = useSettingsWorkspace(Route.useLoaderData().workspace);
	const params = Route.useParams();
	const { tab } = Route.useSearch();
	const client = useQueryClient();
	const channel = workspace?.channels.find(
		(item) => item.id === params.channelId,
	);
	if (!workspace?.canManageWorkspace || !channel)
		return <Navigate to="/" replace />;

	return (
		<SettingsPage
			title={`#${channel.name}`}
			workspace={workspace}
			channel={channel}
		>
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
						className="ui-control -mb-px border-b-2 border-transparent pb-2.5 font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 aria-[current=page]:border-foreground aria-[current=page]:text-foreground"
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
								await client.invalidateQueries({
									queryKey: workspaceOptions(workspace.user.id).queryKey,
								});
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
		</SettingsPage>
	);
}
