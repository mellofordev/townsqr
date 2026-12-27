import { useQueryClient } from "@tanstack/react-query";
import {
	createFileRoute,
	Link,
	Navigate,
	redirect,
} from "@tanstack/react-router";
import { channelAccessOptions } from "@townsqr/client/access";
import { invalidateWorkspace } from "@townsqr/client/workspace";
import { useEffect } from "react";
import { DeleteAction } from "#/components/delete-menu.tsx";
import { ChannelIconMenu } from "#/features/channels/channel-icon-menu.tsx";
import { ChannelAccess } from "#/features/settings/channel-access.tsx";
import {
	SettingsGroup,
	SettingsLayout,
	SettingsRow,
	settingsTabClass,
} from "#/features/settings/layout.tsx";
import { NameForm } from "#/features/settings/name-form.tsx";
import { api } from "#/lib/api.ts";
import { channelSettingsLink } from "#/lib/links.ts";
import { useWorkspace } from "#/store/workspace.ts";

export const Route = createFileRoute(
	"/$workspace/settings/channels/$channelSlug/{-$section}",
)({
	beforeLoad: ({ context, params }) => {
		const { workspace } = context;
		const channel = workspace.channels.find(
			(item) => item.slug === params.channelSlug,
		);
		if (!workspace.canManageWorkspace || !channel)
			throw redirect({
				to: "/$workspace",
				params: { workspace: workspace.slug },
			});
		if (params.section !== undefined && params.section !== "access")
			throw redirect(channelSettingsLink(workspace.slug, channel.slug));
		return { channel, section: params.section };
	},
	loader: async ({ context }) => {
		if (context.section === "access")
			await context.queryClient.prefetchQuery(
				channelAccessOptions(api, context.workspace, context.channel),
			);
	},
	component: ChannelSettings,
	head: () => ({ meta: [{ title: "Channel settings | Townsqr" }] }),
});

function ChannelSettings() {
	const workspace = useWorkspace();
	const { channel: opened, section } = Route.useRouteContext();
	const client = useQueryClient();
	const navigate = Route.useNavigate();
	const channel = workspace.channels.find((item) => item.id === opened.id);
	const slug = channel?.slug;
	useEffect(() => {
		if (!slug || slug === opened.slug) return;
		void navigate({
			to: ".",
			params: (current) => ({ ...current, channelSlug: slug }),
			replace: true,
		});
	}, [slug, opened.slug, navigate]);
	if (!channel)
		return (
			<Navigate
				to="/$workspace"
				params={{ workspace: workspace.slug }}
				replace
			/>
		);

	return (
		<SettingsLayout title={`#${channel.name}`}>
			<nav
				aria-label="Channel settings"
				className="mb-6 flex gap-6 border-b px-4"
			>
				{([undefined, "access"] as const).map((key) => (
					<Link
						key={key ?? "general"}
						{...channelSettingsLink(workspace.slug, channel.slug, key)}
						replace
						activeOptions={{ exact: true }}
						className={settingsTabClass}
					>
						{key ? "Access" : "General"}
					</Link>
				))}
			</nav>
			{section === "access" ? (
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
								await api.channels.rename({
									organizationId: workspace.id,
									channelId: channel.id,
									name,
								});
								await invalidateWorkspace(client, workspace);
							}}
						/>
						<SettingsRow
							title="Icon"
							description="An emoji or icon shown beside the channel name."
						>
							<ChannelIconMenu
								channel={channel}
								framed
								className="size-5 shrink-0"
							/>
						</SettingsRow>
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
