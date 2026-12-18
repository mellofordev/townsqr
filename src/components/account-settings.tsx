import { SignOutIcon } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Avatar } from "#/components/avatar.tsx";
import { NameForm, SettingsRow } from "#/components/settings.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Label } from "#/components/ui/label.tsx";
import { useDarkMode, useSignOut } from "#/hooks/use-account.ts";
import type { getAccountInfo } from "#/lib/account.ts";
import { authClient } from "#/lib/auth-client.ts";
import type { Workspace } from "#/lib/workspace.ts";

type Account = Awaited<ReturnType<typeof getAccountInfo>>;

export function AccountSettings({
	workspace,
	account,
}: {
	workspace: Pick<Workspace, "user" | "name" | "role">;
	account: Account;
}) {
	const { user } = workspace;
	const client = useQueryClient();
	const { dark, setDark } = useDarkMode();
	const joined = account.createdAt.toLocaleDateString("en-US", {
		month: "short",
		year: "numeric",
		timeZone: "UTC",
	});
	return (
		<div className="divide-y">
			<section className="grid gap-5 pb-6">
				<div className="flex items-center gap-3">
					<Avatar name={user.name} className="size-12 text-[15px]" />
					<div className="min-w-0 [overflow-wrap:anywhere]">
						<p className="select-all text-body font-medium">{user.email}</p>
						<p className="text-muted-foreground">Joined TownSqr in {joined}</p>
					</div>
				</div>
				<NameForm
					value={user.name}
					onSave={async (name) => {
						const { error } = await authClient.updateUser({ name });
						if (error) throw new Error("Profile update failed.");
						await Promise.all([
							client.invalidateQueries({ queryKey: ["auth", "session"] }),
							client.invalidateQueries({ queryKey: ["workspace", user.id] }),
							client.invalidateQueries({ queryKey: ["feed", user.id] }),
						]);
					}}
				/>
			</section>
			<section className="grid gap-5 py-6">
				<SettingsRow title="Current workspace">
					<div className="flex min-w-0 items-center gap-2">
						<span className="truncate">{workspace.name}</span>
						<span className="rounded-md bg-muted px-2 py-0.5 text-xs capitalize">
							{workspace.role}
						</span>
					</div>
				</SettingsRow>
				<SettingsRow title="Dark mode" description="Applies to this browser.">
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
			</section>
			<section className="grid gap-5 pt-6">
				<h2 className="text-body font-semibold">Sign-in and security</h2>
				{account.hasPassword && <PasswordSettings />}
				{account.hasGoogle && (
					<SettingsRow
						title="Google"
						description="You can sign in with your Google account."
					>
						<span className="text-muted-foreground">Connected</span>
					</SettingsRow>
				)}
				<SessionSettings />
			</section>
		</div>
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
		onSuccess: () => setOpen(false),
	});
	return (
		<div>
			<SettingsRow
				title="Password"
				description={
					change.isSuccess ? (
						<output>Password changed.</output>
					) : (
						"Use your email and password to sign in."
					)
				}
			>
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
					className="mt-5 grid gap-4"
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
						disabled={change.isPending}
					>
						{change.isPending ? "Updating…" : "Update password"}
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
	});
	return (
		<>
			<SettingsRow
				title="Other sessions"
				description={
					others.isSuccess ? (
						<output>Signed out of all other sessions.</output>
					) : (
						"Stay signed in here and sign out everywhere else."
					)
				}
			>
				<Button
					variant="outline"
					disabled={others.isPending || logout.isPending}
					onClick={() => others.mutate()}
				>
					{others.isPending ? "Signing out…" : "Sign out others"}
				</Button>
			</SettingsRow>
			<SettingsRow
				title="This session"
				description="Sign out of TownSqr in this browser."
			>
				<Button
					variant="outline"
					disabled={logout.isPending || others.isPending}
					onClick={() => logout.mutate()}
				>
					<SignOutIcon /> {logout.isPending ? "Signing out…" : "Sign out"}
				</Button>
			</SettingsRow>
			{(logout.isError || others.isError) && (
				<p role="alert" className="text-destructive">
					Could not sign out. Try again.
				</p>
			)}
		</>
	);
}
