import { SignOutIcon } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { PictureEditor } from "#/components/picture-editor.tsx";
import { NameForm, SettingsGroup, SettingsRow } from "#/components/settings.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Label } from "#/components/ui/label.tsx";
import { notifySuccess } from "#/components/ui/toast.tsx";
import { useDarkMode, useSignOut } from "#/hooks/use-account.ts";
import { type getAccountInfo, updateAvatar } from "#/lib/account.ts";
import { authClient } from "#/lib/auth-client.ts";
import { sessionKey, userKeys } from "#/lib/query-keys.ts";
import type { Workspace } from "#/lib/workspace.ts";

type Account = Awaited<ReturnType<typeof getAccountInfo>>;

export function AccountSettings({
	workspace,
	account,
	tab,
}: {
	tab?: "security";
	workspace: Pick<Workspace, "user" | "name" | "role">;
	account: Account;
}) {
	const { user } = workspace;
	const client = useQueryClient();
	const { dark, setDark } = useDarkMode();
	async function refreshProfile() {
		await Promise.all([
			client.invalidateQueries({ queryKey: sessionKey }),
			...Object.values(userKeys(user.id)).map((queryKey) =>
				client.invalidateQueries({ queryKey }),
			),
		]);
	}
	return (
		<>
			<nav aria-label="Account settings" className="mb-6 flex gap-6 border-b px-4">
				{([undefined, "security"] as const).map((key) => (
					<Link
						key={key ?? "profile"}
						to="/settings/account"
						search={{ tab: key }}
						replace
						aria-current={tab === key ? "page" : undefined}
						activeOptions={{ exact: true }}
						className="ui-control -mb-px border-b-2 border-transparent pb-2.5 font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 aria-[current=page]:border-foreground aria-[current=page]:text-foreground"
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
		</>
	);
}

function PasswordSettings() {
	const [open, setOpen] = useState(false);
	const change = useMutation({
		mutationFn: async (form: HTMLFormElement) => {
			const data = new FormData(form);
			const currentPassword = String(data.get("current"));
			const newPassword = String(data.get("new"));
			if (newPassword === currentPassword)
				throw new Error("Choose a different password.");
			if (newPassword !== data.get("confirm"))
				throw new Error("The new passwords don’t match.");
			const { error } = await authClient.changePassword({
				currentPassword,
				newPassword,
			});
			if (error)
				throw new Error(
					"Could not change your password. Check your current password and try again.",
				);
			form.reset();
		},
		gcTime: 0,
		onSuccess: () => {
			setOpen(false);
			notifySuccess("Password changed.");
		},
	});
	return (
		<div>
			<SettingsRow title="Password">
				<Button
					variant="outline"
					disabled={change.isPending}
					aria-expanded={open}
					onClick={() => {
						change.reset();
						setOpen(!open);
					}}
				>
					{open ? "Cancel" : "Change password"}
				</Button>
			</SettingsRow>
			{open && (
				<form
					className="grid gap-4 pb-4"
					onSubmit={(event) => {
						event.preventDefault();
						if (!change.isPending) change.mutate(event.currentTarget);
					}}
				>
					{[
						["current", "Current password"],
						["new", "New password"],
						["confirm", "Confirm new password"],
					].map(([name, label]) => (
						<div className="grid gap-2" key={name}>
							<Label htmlFor={name}>{label}</Label>
							<Input
								id={name}
								name={name}
								required
								type="password"
								autoComplete={
									name === "current" ? "current-password" : "new-password"
								}
								minLength={name === "current" ? undefined : 8}
								readOnly={change.isPending}
							/>
						</div>
					))}
					{change.error && (
						<p role="alert" className="text-destructive">
							{change.error.message}
						</p>
					)}
					<Button
						type="submit"
						className="justify-self-end"
						loading={change.isPending}
					>
						Update password
					</Button>
				</form>
			)}
		</div>
	);
}

function SessionSettings() {
	const logout = useSignOut();
	const others = useMutation({
		mutationFn: async () => {
			const { error } = await authClient.revokeOtherSessions();
			if (error) throw new Error("Could not sign out other sessions.");
		},
		onSuccess: () => notifySuccess("Signed out of all other sessions."),
	});
	return (
		<SettingsGroup>
			<SettingsRow title="Other sessions">
				<Button
					variant="outline"
					disabled={logout.isPending}
					loading={others.isPending}
					onClick={() => others.mutate()}
				>
					Sign out others
				</Button>
			</SettingsRow>
			<SettingsRow title="This session">
				<Button
					variant="outline"
					disabled={others.isPending}
					loading={logout.isPending}
					onClick={() => logout.mutate()}
				>
					<SignOutIcon /> Sign out
				</Button>
			</SettingsRow>
			{(logout.isError || others.isError) && (
				<p role="alert" className="py-3 text-destructive">
					Could not sign out. Try again.
				</p>
			)}
		</SettingsGroup>
	);
}
