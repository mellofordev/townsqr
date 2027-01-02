import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { refreshSession } from "@townsqr/client/sessions";
import type { Session } from "@townsqr/contract/sessions";
import type { Workspace } from "@townsqr/contract/workspace";
import { useState } from "react";
import { toast } from "sonner";
import { DotsThreeIcon, PencilIcon, TrashIcon } from "#/components/icons.tsx";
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
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { Input } from "#/components/ui/input.tsx";
import { api } from "#/lib/api.ts";

export function SessionMenu({
	workspace,
	session,
}: {
	workspace: Workspace;
	session: Session;
}) {
	const client = useQueryClient();
	const navigate = useNavigate();
	const [dialog, setDialog] = useState<"rename" | "delete" | null>(null);
	const target = { organizationId: workspace.id, sessionId: session.id };
	const refresh = () =>
		refreshSession(
			client,
			{ userId: workspace.user.id, workspaceId: workspace.id },
			session.id,
		);
	const rename = useMutation({
		mutationFn: (title: string) => api.sessions.rename({ ...target, title }),
		onSuccess: () => {
			refresh();
			setDialog(null);
		},
		onError: () => toast.error("Could not rename this session. Try again."),
	});
	const remove = useMutation({
		mutationFn: () => api.sessions.remove(target),
		onSuccess: async () => {
			setDialog(null);
			await navigate({
				to: "/$workspace/agents/{-$sessionId}",
				params: { workspace: workspace.slug },
			});
			refresh();
		},
		onError: () => toast.error("Could not delete this session. Try again."),
	});
	const busy = rename.isPending || remove.isPending;
	return (
		<>
			<DropdownMenu>
				<DropdownMenuTrigger
					render={
						<Button
							variant="ghost"
							size="icon-sm"
							aria-label="Session options"
							className="text-muted-foreground"
						/>
					}
				>
					<DotsThreeIcon />
				</DropdownMenuTrigger>
				<DropdownMenuContent align="end" className="w-44">
					<DropdownMenuItem onClick={() => setDialog("rename")}>
						<PencilIcon className="text-muted-foreground" />
						Rename
					</DropdownMenuItem>
					<DropdownMenuItem
						className="text-destructive"
						onClick={() => setDialog("delete")}
					>
						<TrashIcon />
						Delete
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
			<Dialog
				open={dialog !== null}
				onOpenChange={(open) => {
					if (!open && !busy) setDialog(null);
				}}
			>
				<DialogContent showCloseButton={false} className="sm:max-w-sm">
					{dialog === "rename" ? (
						<form
							className="grid gap-4"
							onSubmit={(event) => {
								event.preventDefault();
								const title = String(
									new FormData(event.currentTarget).get("title"),
								).trim();
								if (title && !busy) rename.mutate(title);
							}}
						>
							<DialogHeader>
								<DialogTitle>Rename session</DialogTitle>
							</DialogHeader>
							<Input
								name="title"
								aria-label="Session name"
								defaultValue={session.title}
								maxLength={120}
								required
							/>
							<div className="flex justify-end gap-2">
								<Button
									type="button"
									variant="ghost"
									disabled={busy}
									onClick={() => setDialog(null)}
								>
									Cancel
								</Button>
								<Button type="submit" loading={rename.isPending}>
									Save
								</Button>
							</div>
						</form>
					) : (
						<>
							<DialogHeader>
								<DialogTitle>Delete this session?</DialogTitle>
								<DialogDescription>
									Its messages are deleted and any work in it stops. Files your
									agents changed stay as they are.
								</DialogDescription>
							</DialogHeader>
							<div className="flex justify-end gap-2">
								<Button
									variant="ghost"
									disabled={busy}
									onClick={() => setDialog(null)}
								>
									Cancel
								</Button>
								<Button
									variant="destructive"
									loading={remove.isPending}
									onClick={() => remove.mutate()}
								>
									Delete session
								</Button>
							</div>
						</>
					)}
				</DialogContent>
			</Dialog>
		</>
	);
}
