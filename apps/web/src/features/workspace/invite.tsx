import { useMutation } from "@tanstack/react-query";
import { links } from "@townsqr/contract/links";
import { toast } from "sonner";
import { CopyIcon, UserPlusIcon } from "#/components/icons.tsx";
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

export function CopyInviteLink({
	code,
	compact = false,
}: {
	code: string;
	compact?: boolean;
}) {
	const copy = useMutation({
		mutationFn: async () =>
			navigator.clipboard.writeText(
				new URL(links.join(code), window.location.origin).href,
			),
		onSuccess: () => {
			toast.success("Invite link copied.");
		},
		onError: () => {
			toast.error(
				compact
					? "Could not copy the link. Check your clipboard permissions."
					: "Could not copy the link. Select the invite code to copy it manually.",
			);
		},
	});
	return (
		<Button
			variant={compact ? "outline" : "default"}
			size={compact ? "sm" : "default"}
			onClick={() => copy.mutate()}
			loading={copy.isPending}
		>
			<CopyIcon /> {compact ? "Copy link" : "Copy invite link"}
		</Button>
	);
}

export function InviteCode({ code }: { code: string }) {
	return (
		<>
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
			<CopyInviteLink code={code} />
		</>
	);
}

export function Invite({
	code,
	open,
	onOpenChange,
}: {
	code: string;
	open?: boolean;
	onOpenChange?: (open: boolean) => void;
}) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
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
				<InviteCode code={code} />
			</DialogContent>
		</Dialog>
	);
}
