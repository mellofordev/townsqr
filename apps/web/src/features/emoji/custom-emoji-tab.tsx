import { useMutation, useQueryClient } from "@tanstack/react-query";
import { customEmojiOptions } from "@townsqr/client/emoji";
import type { CustomEmoji } from "@townsqr/contract/emoji";
import { type ComponentProps, useState } from "react";
import { toast } from "sonner";
import { PlusIcon, TrashIcon } from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { api } from "#/lib/api.ts";
import { useWorkspace } from "#/store/workspace.ts";
import { CustomEmojiForm } from "./custom-emoji-form.tsx";
import { customItem } from "./emoji-items.ts";
import { PickerGrid } from "./picker-grid.tsx";

function RemoveMenu({ emoji }: { emoji: CustomEmoji[] }) {
	const workspace = useWorkspace();
	const client = useQueryClient();
	const remove = useMutation({
		mutationFn: ({ id }: CustomEmoji) =>
			api.emoji.remove({ organizationId: workspace.id, emojiId: id }),
		onSuccess: (_, { id }) =>
			client.setQueryData(
				customEmojiOptions(api, workspace).queryKey,
				(items = []) => items.filter((item) => item.id !== id),
			),
		onError: () => {
			toast.error("Could not remove the emoji. Try again.", {
				id: "custom-emoji",
			});
		},
	});
	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				render={
					<Button
						type="button"
						size="xs"
						variant="ghost"
						className="text-muted-foreground"
					/>
				}
			>
				<TrashIcon /> Remove
			</DropdownMenuTrigger>
			<DropdownMenuContent
				align="end"
				aria-label="Remove emoji"
				className="max-h-[min(var(--available-height),18rem)]"
			>
				{emoji.map((item) => {
					const { label, src } = customItem(item, workspace.id);
					return (
						<DropdownMenuItem
							key={item.id}
							closeOnClick={false}
							disabled={remove.isPending}
							onClick={() => remove.mutate(item)}
						>
							<img src={src} alt="" className="size-5 object-contain" />
							<span className="truncate">{label}</span>
						</DropdownMenuItem>
					);
				})}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

export function CustomEmojiTab({
	emoji,
	onPick,
	...props
}: { emoji: CustomEmoji[] } & Pick<
	ComponentProps<typeof PickerGrid<ReturnType<typeof customItem>>>,
	"selected" | "onPick"
>) {
	const workspace = useWorkspace();
	const [adding, setAdding] = useState(false);
	if (adding)
		return (
			<CustomEmojiForm
				onCancel={() => setAdding(false)}
				onDone={(added) => onPick(customItem(added, workspace.id))}
			/>
		);
	const removable = emoji.filter((item) => item.canRemove);
	return (
		<PickerGrid
			label="Search emoji"
			groups={[
				{
					value: "Workspace emoji",
					items: emoji.map((item) => customItem(item, workspace.id)),
				},
			]}
			empty="Add your team’s own emoji. Everyone in the workspace can use them."
			onPick={onPick}
			{...props}
		>
			<div className="flex justify-end gap-1 px-1">
				{removable.length > 0 && <RemoveMenu emoji={removable} />}
				<Button
					type="button"
					size="xs"
					variant="ghost"
					className="text-muted-foreground"
					onClick={() => setAdding(true)}
				>
					<PlusIcon /> Add custom emoji
				</Button>
			</div>
		</PickerGrid>
	);
}
