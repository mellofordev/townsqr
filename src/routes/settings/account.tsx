import { createFileRoute, Navigate } from "@tanstack/react-router";
import { AccountSettings } from "#/components/account-settings.tsx";
import { SettingsPage, useSettingsWorkspace } from "#/components/settings.tsx";
import { getAccountInfo } from "#/lib/account.ts";
import { requireWorkspaceRoute } from "#/lib/route-guards.ts";

export const Route = createFileRoute("/settings/account")({
	loader: async ({ context }) => {
		const workspace = await requireWorkspaceRoute({ context });
		return { workspace, account: await getAccountInfo() };
	},
	component: AccountPage,
	head: () => ({ meta: [{ title: "Account settings | TownSqr" }] }),
});

function AccountPage() {
	const { workspace: initial, account } = Route.useLoaderData();
	const workspace = useSettingsWorkspace(initial);
	if (!workspace) return <Navigate to="/" replace />;
	return (
		<SettingsPage workspace={workspace}>
			<AccountSettings workspace={workspace} account={account} />
		</SettingsPage>
	);
}
