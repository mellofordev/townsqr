import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";
import {
	NameForm,
	SettingsGroup,
	SettingsLayout,
	SettingsRow,
	settingsTabClass,
} from "#/components/settings/layout.tsx";
import { PictureEditor } from "#/components/settings/picture-editor.tsx";
import {
	PasswordSettings,
	SessionSettings,
} from "#/components/settings/security.tsx";
import { getAccountInfo, updateAvatar } from "#/functions/account.ts";
import { authClient } from "#/lib/auth-client.ts";
import { invalidateProfile } from "#/store/query-keys.ts";
import { useDarkMode } from "#/store/ui.tsx";
import { useWorkspace } from "#/store/workspace.ts";

export const Route = createFileRoute("/_workspace/settings/account")({
	validateSearch: z.object({
		tab: z.literal("security").optional().catch(undefined),
	}),
	loader: () => getAccountInfo(),
	component: AccountPage,
	head: () => ({ meta: [{ title: "Account settings | TownSqr" }] }),
});

function AccountPage() {
	const account = Route.useLoaderData();
	const { tab } = Route.useSearch();
	const workspace = useWorkspace();

	const { user } = workspace;
	const client = useQueryClient();
	const { dark, setDark } = useDarkMode();
	const refreshProfile = () => invalidateProfile(client, user.id);
	return (
		<SettingsLayout title="Account" workspace={workspace}>
			<nav
				aria-label="Account settings"
				className="mb-6 flex gap-6 border-b px-4"
			>
				{([undefined, "security"] as const).map((key) => (
					<Link
						key={key ?? "profile"}
						to="/settings/account"
						search={{ tab: key }}
						replace
						aria-current={tab === key ? "page" : undefined}
						activeOptions={{ exact: true }}
						className={settingsTabClass}
					>
						{key ? "Sign-in and security" : "Profile"}
					</Link>
				))}
			</nav>
			{tab === "security" ? (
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
				</section>
			) : (
				<section aria-label="Profile" className="grid gap-8">
					<SettingsGroup>
						<PictureEditor
							kind="photo"
							name={user.name}
							image={user.image}
							onSave={async (data) => {
								await updateAvatar({ data });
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
							<button
								type="button"
								role="switch"
								aria-label="Dark mode"
								aria-checked={dark}
								className="ui-control flex h-5 w-9 items-center rounded-full bg-foreground/20 p-0.5 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 dark:bg-foreground"
								onClick={() => setDark(!dark)}
							>
								<span className="ui-switch-thumb size-4 rounded-full bg-background shadow-sm dark:translate-x-4" />
							</button>
						</SettingsRow>
					</SettingsGroup>
				</section>
			)}
		</SettingsLayout>
	);
}
