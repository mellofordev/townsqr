import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { invalidateProfile } from "@townsqr/client/query-keys";
import { accountOptions } from "@townsqr/client/session";
import { DeleteAccount } from "#/components/settings/danger-zone.tsx";
import {
	SettingsGroup,
	SettingsLayout,
	SettingsRow,
	settingsTabClass,
} from "#/components/settings/layout.tsx";
import { NameForm } from "#/components/settings/name-form.tsx";
import { PictureEditor } from "#/components/settings/picture-editor.tsx";
import {
	PasswordSettings,
	SessionSettings,
} from "#/components/settings/security.tsx";
import { Switch } from "#/components/ui/switch.tsx";
import { api } from "#/lib/api.ts";
import { authClient } from "#/lib/auth-client.ts";
import { useDarkMode } from "#/store/ui.tsx";
import { useWorkspace } from "#/store/workspace.ts";

export const Route = createFileRoute(
	"/$workspace/settings/account/{-$section}",
)({
	beforeLoad: ({ params }) => {
		if (params.section !== undefined && params.section !== "security")
			throw redirect({
				to: "/$workspace/settings/account/{-$section}",
				params: { workspace: params.workspace },
			});
		return { section: params.section };
	},
	loader: ({ context }) =>
		context.queryClient.ensureQueryData(
			accountOptions(api, context.workspace.user.id),
		),
	component: AccountPage,
	head: () => ({ meta: [{ title: "Account settings | TownSqr" }] }),
});

function AccountPage() {
	const { section } = Route.useRouteContext();
	const workspace = useWorkspace();

	const { user } = workspace;
	const { data: account } = useSuspenseQuery(accountOptions(api, user.id));
	const client = useQueryClient();
	const { dark, setDark } = useDarkMode();
	const refreshProfile = () => invalidateProfile(client, user.id);
	return (
		<SettingsLayout title="Account">
			<nav
				aria-label="Account settings"
				className="mb-6 flex gap-6 border-b px-4"
			>
				{([undefined, "security"] as const).map((key) => (
					<Link
						key={key ?? "profile"}
						to="/$workspace/settings/account/{-$section}"
						params={{ workspace: workspace.slug, section: key }}
						replace
						aria-current={section === key ? "page" : undefined}
						activeOptions={{ exact: true }}
						className={settingsTabClass}
					>
						{key ? "Sign-in and security" : "Profile"}
					</Link>
				))}
			</nav>
			{section === "security" ? (
				<section aria-label="Sign-in and security" className="grid gap-8">
					<SettingsGroup>
						{account.hasPassword && <PasswordSettings />}
						{account.hasGoogle && (
							<SettingsRow title="Google">
								<span className="text-muted-foreground">Connected</span>
							</SettingsRow>
						)}
					</SettingsGroup>
					<SessionSettings />
					<DeleteAccount workspace={workspace} account={account} />
				</section>
			) : (
				<section aria-label="Profile" className="grid gap-8">
					<SettingsGroup>
						<PictureEditor
							kind="photo"
							name={user.name}
							image={user.image}
							onSave={async (image) => {
								await api.account.setAvatar(
									image ? { photo: image } : { remove: true },
								);
								await refreshProfile();
							}}
						/>
						<NameForm
							value={user.name}
							onSave={async (name) => {
								const { error } = await authClient.updateUser({ name });
								if (error) throw new Error("Profile update failed.");
								await refreshProfile();
							}}
						/>
						<SettingsRow title="Email">
							<span className="min-w-0 select-all text-muted-foreground [overflow-wrap:anywhere]">
								{user.email}
							</span>
						</SettingsRow>
					</SettingsGroup>
					<SettingsGroup>
						<SettingsRow title="Current workspace">
							<div className="flex min-w-0 items-center gap-2">
								<span className="truncate">{workspace.name}</span>
								<span className="rounded-md bg-muted px-2 py-0.5 text-xs capitalize">
									{workspace.role}
								</span>
							</div>
						</SettingsRow>
						<SettingsRow title="Dark mode">
							<Switch
								aria-label="Dark mode"
								checked={dark}
								onCheckedChange={setDark}
							/>
						</SettingsRow>
					</SettingsGroup>
				</section>
			)}
		</SettingsLayout>
	);
}
