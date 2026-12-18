import { CheckIcon, CopyIcon, UserPlusIcon } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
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

export function Invite({
	code,
	open,
	onOpenChange,
}: {
	code: string;
	open?: boolean;
	onOpenChange?: (open: boolean) => void;
}) {
	const copy = useMutation({
		mutationFn: () =>
			navigator.clipboard.writeText(
				`${window.location.origin}/join?inviteCode=${encodeURIComponent(code)}`,
			),
	});
	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				copy.reset();
				onOpenChange?.(next);
			}}
		>
			{open === undefined && (
				<DialogTrigger
					render={
						<Button
							variant="ghost"
							className="ui-row h-[34px] w-full justify-start gap-2 rounded-lg px-2 text-foreground/70 hover:bg-(--workspace-hover) [&_svg]:text-foreground/50"
						/>
					}
				>
					<UserPlusIcon />
					Invite people
				</DialogTrigger>
			)}
			<DialogContent>
				<DialogHeader>
					<DialogTitle>Invite people</DialogTitle>
					<DialogDescription>
						Anyone with the link or code can join this workspace. Restricted
						channels require separate access.
					</DialogDescription>
				</DialogHeader>
				<div className="grid gap-2">
					<Label htmlFor="invite-code">Invite code</Label>
					<Input
						id="invite-code"
						readOnly
						value={code}
						className="font-mono"
						onFocus={(event) => event.target.select()}
					/>
				</div>
				<Button onClick={() => copy.mutate()} disabled={copy.isPending}>
					<span
						aria-hidden="true"
						className="ui-copy-icon grid"
						data-copied={copy.isSuccess}
					>
						<CopyIcon />
						<CheckIcon />
					</span>
					<span aria-live="polite">
						{copy.isSuccess ? "Link copied" : "Copy invite link"}
					</span>
				</Button>
				{copy.isError && (
					<p role="alert" className="text-xs">
						Select the code above to copy it manually.
					</p>
				)}
			</DialogContent>
		</Dialog>
	);
}
