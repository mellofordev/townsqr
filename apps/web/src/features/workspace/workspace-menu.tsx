import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { userKeys } from "@townsqr/client/query-keys";
import { workspaceListOptions } from "@townsqr/client/workspace";
import type { Workspace, WorkspaceChoice } from "@townsqr/contract/workspace";
import { useState } from "react";
import { toast } from "sonner";
import { WorkspaceAvatar } from "#/components/avatar.tsx";
import {
	BuildingsIcon,
	CaretRightIcon,
	CaretUpDownIcon,
	CheckIcon,
	PlusIcon,
	SquaresFourIcon,
	UserPlusIcon,
} from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuSub,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { api } from "#/lib/api.ts";
import { Invite } from "./invite.tsx";

type Summary = Pick<
	Workspace,
	"id" | "slug" | "user" | "name" | "logo" | "inviteCode" | "canManageWorkspace"
>;

type MenuProps = { workspace: Summary; close?: () => void };

export function WorkspaceMenu({ workspace, close }: MenuProps) {
	const [inviteOpen, setInviteOpen] = useState(false);
	return (
		<>
			<DropdownMenu>
				<DropdownMenuTrigger
					render={
						<Button
							variant="ghost"
							aria-label={`${workspace.name} workspace`}
							className="h-9 w-full justify-start gap-2 rounded-lg px-1.5 text-sm font-semibold hover:bg-(--workspace-hover) aria-expanded:bg-(--workspace-hover)"
						/>
					}
				>
					<WorkspaceAvatar
						workspace={workspace}
						className="size-6 rounded-md text-[11px]"
					/>
					<span className="min-w-0 truncate tracking-[-0.01em]">
						{workspace.name}
					</span>
					<CaretUpDownIcon className="size-3.5 shrink-0 text-muted-foreground" />
				</DropdownMenuTrigger>
				<DropdownMenuContent
					align="start"
					side="bottom"
					sideOffset={6}
					aria-label="Workspace"
					className="w-64 min-w-0 max-w-[calc(100vw-4rem)]"
				>
					{workspace.canManageWorkspace && (
						<DropdownMenuItem
							render={
								<Link
									to="/$workspace/settings/workspace"
									params={{ workspace: workspace.slug }}
									onClick={close}
								/>
							}
						>
							<BuildingsIcon className="text-muted-foreground" />
							Workspace settings
						</DropdownMenuItem>
					)}
					{workspace.inviteCode && (
						<DropdownMenuItem onClick={() => setInviteOpen(true)}>
							<UserPlusIcon className="text-muted-foreground" />
							Invite people
						</DropdownMenuItem>
					)}
					<WorkspaceSwitcher workspace={workspace} close={close} />
				</DropdownMenuContent>
			</DropdownMenu>
			{workspace.inviteCode && (
				<Invite
					code={workspace.inviteCode}
					open={inviteOpen}
					onOpenChange={setInviteOpen}
				/>
			)}
		</>
	);
}

function WorkspaceSwitcher({ workspace, close }: MenuProps) {
	const client = useQueryClient();
	const navigate = useNavigate();
	const choices = useQuery(workspaceListOptions(api, workspace.user.id));
	const change = useMutation({
		mutationFn: async (item: WorkspaceChoice) => {
			await api.workspaces.setDefault({ organizationId: item.id });
			return item;
		},
		onSuccess: async (item) => {
			await client.invalidateQueries({
				queryKey: userKeys(workspace.user.id).workspace,
			});
			close?.();
			await navigate({ to: "/$workspace", params: { workspace: item.slug } });
		},
		onError: () => {
			toast.error("Could not switch workspaces. Try again.", {
				id: "switch-workspace",
			});
		},
	});
	return (
		<DropdownMenuSub>
			<DropdownMenuSubTrigger>
				<SquaresFourIcon className="text-muted-foreground" />
				Switch workspace
				<CaretRightIcon className="ml-auto text-muted-foreground" />
			</DropdownMenuSubTrigger>
			<DropdownMenuContent
				side="right"
				align="end"
				aria-label="Workspaces"
				className="w-56"
			>
				{choices.data?.items.map((item) => (
					<DropdownMenuItem
						key={item.id}
						closeOnClick={item.id === workspace.id}
						disabled={change.isPending}
						onClick={() => {
							if (item.id !== workspace.id) change.mutate(item);
						}}
					>
						<WorkspaceAvatar workspace={item} className="size-5 text-[10px]" />
						<span className="truncate">{item.name}</span>
						{item.id === workspace.id && <CheckIcon className="ml-auto" />}
					</DropdownMenuItem>
				))}
				<DropdownMenuSeparator />
				<DropdownMenuItem
					render={<Link to="/join/{-$inviteCode}" onClick={close} />}
				>
					<PlusIcon />
					Join workspace
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenuSub>
	);
}
