import { createFileRoute, Navigate } from "@tanstack/react-router";
import { z } from "zod";
import { AccountSettings } from "#/components/account-settings.tsx";
import { SettingsPage, useSettingsWorkspace } from "#/components/settings.tsx";
import { getAccountInfo } from "#/functions/account.ts";
import { requireWorkspaceRoute } from "#/lib/route-guards.ts";

export const Route = createFileRoute("/settings/account")({
	validateSearch: z.object({
		tab: z.literal("security").optional().catch(undefined),
	}),
	loader: async ({ context }) => {
		const { workspace } = await requireWorkspaceRoute({ context });
		return { workspace, account: await getAccountInfo() };
	},
	component: AccountPage,
	head: () => ({ meta: [{ title: "Account settings | TownSqr" }] }),
});

function AccountPage() {
	const { workspace: initial, account } = Route.useLoaderData();
	const { tab } = Route.useSearch();
	const workspace = useSettingsWorkspace(initial);
	if (!workspace) return <Navigate to="/" replace />;
	return (
		<SettingsPage title="Account" workspace={workspace}>
			<AccountSettings workspace={workspace} account={account} tab={tab} />
		</SettingsPage>
	);
}
