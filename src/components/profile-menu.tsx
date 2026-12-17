import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronsUpDown, LogOut, Moon, Settings2 } from "lucide-react";
import { useRef, useState } from "react";
import { Avatar } from "#/components/avatar.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "#/components/ui/dialog.tsx";
import {
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Label } from "#/components/ui/label.tsx";
import { authClient } from "#/lib/auth-client.ts";
import type { Workspace } from "#/lib/workspace.ts";

type Profile = Pick<Workspace, "user" | "name" | "role">;

export function ProfileMenu({ workspace }: { workspace: Profile }) {
	const { user } = workspace;
	const trigger = useRef<HTMLButtonElement>(null);
	const [settings, setSettings] = useState(false);
	const logout = useMutation({
		mutationFn: async () => {
			const result = await authClient.signOut();
			if (result.error) throw new Error("Sign out failed.");
		},
		onSuccess: () => window.location.replace("/login"),
	});

	return (
		<>
			<DropdownMenu>
				<DropdownMenuTrigger
					render={
						<Button
							ref={trigger}
							aria-label="Profile menu"
							variant="ghost"
							className="ui-row mt-1 h-9 w-full justify-start gap-2 rounded-lg px-1.5 hover:bg-(--workspace-hover) aria-expanded:bg-(--workspace-selected)"
						/>
					}
				>
					<Avatar
						name={user.name}
						small
						className="bg-foreground/10 text-foreground/80"
					/>
					<span className="truncate">
						{user.name === user.email ? "My account" : user.name}
					</span>
					<ChevronsUpDown className="ml-auto size-3.5 text-muted-foreground" />
				</DropdownMenuTrigger>
				<DropdownMenuContent
					align="start"
					side="top"
					sideOffset={6}
					aria-label="Profile"
					className="w-64 min-w-0 max-w-[calc(100vw-1.5rem)]"
				>
					<div className="flex items-center gap-2.5 px-2 pt-2 pb-2.5">
						<Avatar name={user.name} className="size-8" />
						<div className="min-w-0">
							{user.name !== user.email && (
								<p className="truncate text-sm font-semibold">{user.name}</p>
							)}
							<p className="truncate text-xs text-muted-foreground">
								{user.email}
							</p>
						</div>
					</div>
					<div className="mx-1 mb-1 flex min-w-0 items-center justify-between gap-2 rounded-lg bg-muted px-2.5 py-1.5 text-xs">
						<span className="truncate font-medium">{workspace.name}</span>
						<span className="shrink-0 text-muted-foreground capitalize">
							{workspace.role}
						</span>
					</div>
					<DropdownMenuItem onClick={() => setSettings(true)}>
						<Settings2 className="text-muted-foreground" />
						Account settings
					</DropdownMenuItem>
					<ThemeSwitch />
					<DropdownMenuItem
						closeOnClick={false}
						disabled={logout.isPending}
						onClick={() => logout.mutate()}
					>
						<LogOut className="text-muted-foreground" />
						{logout.isPending ? "Signing out…" : "Sign out"}
					</DropdownMenuItem>
					{logout.isError && (
						<p role="alert" className="px-2.5 py-1 text-xs text-destructive">
							Could not sign out. Try again.
						</p>
					)}
				</DropdownMenuContent>
			</DropdownMenu>
			<Dialog open={settings} onOpenChange={setSettings}>
				<DialogContent finalFocus={trigger} className="sm:max-w-[25rem]">
					<DialogHeader>
						<DialogTitle>Account settings</DialogTitle>
						<DialogDescription>
							Your profile is shared across workspaces.
						</DialogDescription>
					</DialogHeader>
					<ProfileForm user={user} close={() => setSettings(false)} />
				</DialogContent>
			</Dialog>
		</>
	);
}

function ThemeSwitch() {
	const [dark, setDark] = useState(() =>
		document.documentElement.classList.contains("dark"),
	);
	return (
		<DropdownMenuCheckboxItem
			checked={dark}
			onCheckedChange={(checked) => {
				document.documentElement.classList.toggle("dark", checked);
				setDark(checked);
				try {
					localStorage.setItem("townsqr-theme", checked ? "dark" : "light");
				} catch {
					// Private browsing may disable storage. Keep the current tab usable.
				}
			}}
		>
			<Moon className="text-muted-foreground" />
			Dark mode
			<span
				aria-hidden="true"
				className="ml-auto flex h-3.5 w-6 items-center rounded-full bg-foreground/20 p-0.5 dark:bg-foreground"
			>
				<span className="ui-switch-thumb size-2.5 rounded-full bg-background shadow-sm dark:translate-x-2.5" />
			</span>
		</DropdownMenuCheckboxItem>
	);
}

function ProfileForm({
	user,
	close,
}: {
	user: Profile["user"];
	close: () => void;
}) {
	const [name, setName] = useState(user.name);
	const client = useQueryClient();
	const save = useMutation({
		mutationFn: async () => {
			const result = await authClient.updateUser({ name: name.trim() });
			if (result.error) throw new Error("Profile update failed.");
		},
		onSuccess: async () => {
			await Promise.all([
				client.invalidateQueries({ queryKey: ["auth", "session"] }),
				client.invalidateQueries({ queryKey: ["workspace", user.id] }),
				client.invalidateQueries({ queryKey: ["feed", user.id] }),
			]);
			close();
		},
	});
	const disabled = !name.trim() || name.trim() === user.name || save.isPending;
	return (
		<form
			className="grid min-w-0 gap-4"
			onSubmit={(event) => {
				event.preventDefault();
				if (!disabled) save.mutate();
			}}
		>
			<div className="flex min-w-0 items-center gap-3">
				<Avatar name={name.trim() || user.name} className="size-9 text-xs" />
				<div className="min-w-0">
					<p className="text-xs text-muted-foreground">Email address</p>
					<p className="select-all text-sm [overflow-wrap:anywhere]">
						{user.email}
					</p>
				</div>
			</div>
			<div className="grid gap-2">
				<Label htmlFor="display-name">Display name</Label>
				<Input
					id="display-name"
					value={name}
					onChange={(e) => setName(e.target.value)}
					required
					maxLength={80}
					readOnly={save.isPending}
				/>
			</div>
			{save.isError && (
				<p role="alert" className="text-xs text-destructive">
					Could not save your changes. Try again.
				</p>
			)}
			<div className="mt-1 flex justify-end gap-2">
				<Button
					type="button"
					variant="outline"
					disabled={save.isPending}
					onClick={close}
				>
					Cancel
				</Button>
				<Button type="submit" disabled={disabled}>
					{save.isPending ? "Saving…" : "Save changes"}
				</Button>
			</div>
		</form>
	);
}
