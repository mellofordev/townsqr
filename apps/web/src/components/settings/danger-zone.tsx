import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import { userKeys } from "@townsqr/client/query-keys";
import { hasErrorCode } from "@townsqr/contract/errors";
import type { Account } from "@townsqr/contract/session";
import type { Workspace } from "@townsqr/contract/workspace";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import { SettingsGroup, SettingsRow } from "#/components/settings/layout.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "#/components/ui/dialog.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Label } from "#/components/ui/label.tsx";
import { api } from "#/lib/api.ts";
import { authClient } from "#/lib/auth-client.ts";

function DangerZone({
	className,
	children,
}: {
	className?: string;
	children: ReactNode;
}) {
	return (
		<section className={className}>
			<h2 className="mb-3 px-4 text-body font-semibold">Danger zone</h2>
			<SettingsGroup>{children}</SettingsGroup>
		</section>
	);
}

function ConfirmDialog({
	trigger,
	title,
	description,
	pending,
	onOpenChange,
	children,
}: {
	trigger: string;
	title: string;
	description: ReactNode;
	pending: boolean;
	onOpenChange: (open: boolean) => void;
	children: ReactNode;
}) {
	const [open, setOpen] = useState(false);
	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				if (pending) return;
				setOpen(next);
				onOpenChange(next);
			}}
		>
			<DialogTrigger render={<Button variant="destructive" />}>
				{trigger}
			</DialogTrigger>
			<DialogContent showCloseButton={false} className="sm:max-w-sm">
				<DialogHeader>
					<DialogTitle>{title}</DialogTitle>
					<DialogDescription className="[overflow-wrap:anywhere]">
						{description}
					</DialogDescription>
				</DialogHeader>
				{children}
				<Button
					variant="ghost"
					className="-mt-2"
					disabled={pending}
					onClick={() => {
						setOpen(false);
						onOpenChange(false);
					}}
				>
					Cancel
				</Button>
			</DialogContent>
		</Dialog>
	);
}

export function DeleteWorkspace({ workspace }: { workspace: Workspace }) {
	const [typed, setTyped] = useState("");
	const router = useRouter();
	const client = useQueryClient();
	const remove = useMutation({
		mutationFn: () => api.workspaces.remove({ organizationId: workspace.id }),
		onSuccess: async () => {
			client.removeQueries({ queryKey: userKeys(workspace.user.id).workspace });
			await router.navigate({ to: "/", replace: true });
			toast.success(`${workspace.name} was deleted.`);
		},
		onError: () => {
			toast.error("Could not delete the workspace. Try again.", {
				id: "delete-workspace",
			});
		},
	});
	if (workspace.role !== "owner") return null;
	return (
		<DangerZone className="mt-9">
			<SettingsRow
				title="Delete workspace"
				description="Permanently delete every channel, post, message and file."
			>
				<ConfirmDialog
					trigger="Delete workspace"
					title={`Delete ${workspace.name}?`}
					description="Everyone loses access right away. Channels, posts, direct messages and files are deleted and can’t be recovered."
					pending={remove.isPending}
					onOpenChange={() => setTyped("")}
				>
					<form
						className="grid gap-4"
						onSubmit={(event) => {
							event.preventDefault();
							if (typed === workspace.slug) remove.mutate();
						}}
					>
						<div className="grid gap-2">
							<Label htmlFor="delete-workspace-slug">
								Type <span className="font-mono">{workspace.slug}</span> to
								confirm
							</Label>
							<Input
								id="delete-workspace-slug"
								value={typed}
								onChange={(event) => setTyped(event.target.value)}
								autoComplete="off"
								autoCapitalize="none"
								spellCheck={false}
								readOnly={remove.isPending}
							/>
						</div>
						<Button
							type="submit"
							variant="destructive"
							disabled={typed !== workspace.slug}
							loading={remove.isPending}
						>
							Delete workspace
						</Button>
					</form>
				</ConfirmDialog>
			</SettingsRow>
		</DangerZone>
	);
}

export function DeleteAccount({
	workspace,
	account,
}: {
	workspace: Workspace;
	account: Account;
}) {
	const [password, setPassword] = useState("");
	const [error, setError] = useState<string>();
	const router = useRouter();
	const client = useQueryClient();
	const remove = useMutation({
		mutationFn: () =>
			api.account.remove(account.hasPassword ? { password } : {}),
		onSuccess: async () => {
			await router.navigate({ to: "/login", replace: true });
			client.clear();
			toast.success("Your account was deleted.");
		},
		onError: (cause) => {
			if (hasErrorCode(cause, "PASSWORD_INCORRECT"))
				return setError("That password is incorrect.");
			if (hasErrorCode(cause, "REAUTH_REQUIRED"))
				return setError(
					"For your security, sign out and sign in again before deleting your account.",
				);
			if (hasErrorCode(cause, "ACCOUNT_OWNS_WORKSPACES"))
				return setError("Delete the workspaces you own first.");
			setError("Could not delete your account. Try again.");
		},
	});
	const owned = account.ownedWorkspaces;
	return (
		<DangerZone>
			<SettingsRow
				title="Delete account"
				description={
					owned.length ? (
						<>
							You own{" "}
							{owned.map((item, i) => (
								<span key={item.slug}>
									{i > 0 && ", "}
									<Link
										to="/$workspace/settings/workspace"
										params={{ workspace: item.slug }}
										className="font-medium text-foreground underline underline-offset-2"
									>
										{item.name}
									</Link>
								</span>
							))}
							. Delete {owned.length > 1 ? "those workspaces" : "it"} before
							deleting your account.
						</>
					) : (
						"Permanently delete your account and leave every workspace."
					)
				}
			>
				{!owned.length && (
					<ConfirmDialog
						trigger="Delete account"
						title="Delete your account?"
						description={`You’ll be signed out everywhere and removed from your workspaces, including ${workspace.name}. Posts you wrote stay under your name. This can’t be undone.`}
						pending={remove.isPending}
						onOpenChange={() => {
							setPassword("");
							setError(undefined);
							remove.reset();
						}}
					>
						<form
							className="grid gap-4"
							onSubmit={(event) => {
								event.preventDefault();
								setError(undefined);
								remove.mutate();
							}}
						>
							{account.hasPassword && (
								<div className="grid gap-2">
									<Label htmlFor="delete-account-password">
										Enter your password to confirm
									</Label>
									<Input
										id="delete-account-password"
										type="password"
										value={password}
										onChange={(event) => setPassword(event.target.value)}
										autoComplete="current-password"
										required
										readOnly={remove.isPending}
										aria-invalid={error ? true : undefined}
										aria-describedby={
											error ? "delete-account-error" : undefined
										}
									/>
								</div>
							)}
							{error && (
								<p
									id="delete-account-error"
									role="alert"
									className="text-sm text-destructive-foreground"
								>
									{error}
								</p>
							)}
							{hasErrorCode(remove.error, "REAUTH_REQUIRED") ? (
								<Button
									type="button"
									onClick={async () => {
										await authClient.signOut();
										await router.navigate({ to: "/login", replace: true });
										client.clear();
									}}
								>
									Sign in again
								</Button>
							) : (
								<Button
									type="submit"
									variant="destructive"
									loading={remove.isPending}
									disabled={account.hasPassword && !password}
								>
									Delete account
								</Button>
							)}
						</form>
					</ConfirmDialog>
				)}
			</SettingsRow>
		</DangerZone>
	);
}
