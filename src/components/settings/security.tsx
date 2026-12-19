import { SignOutIcon } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { SettingsGroup, SettingsRow } from "#/components/settings/layout.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Label } from "#/components/ui/label.tsx";
import { useSignOut } from "#/hooks/use-account.ts";
import { authClient } from "#/lib/auth-client.ts";

export function PasswordSettings() {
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
		onMutate: () => toast.loading("Changing password…"),
		onSuccess: (_, _form, id) => {
			setOpen(false);
			toast.success("Password changed.", { id });
		},
		onError: (cause, _, id) => {
			toast.error(cause.message, { id });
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

export function SessionSettings() {
	const logout = useSignOut();
	const others = useMutation({
		mutationFn: async () => {
			const { error } = await authClient.revokeOtherSessions();
			if (error) throw new Error("Could not sign out other sessions.");
		},
		onMutate: () => toast.loading("Signing out other sessions…"),
		onSuccess: (_, _variables, id) => {
			toast.success("Signed out of all other sessions.", { id });
		},
		onError: (_, _variables, id) => {
			toast.error("Could not sign out other sessions. Try again.", { id });
		},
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
		</SettingsGroup>
	);
}
