import type { Post } from "@townsqr/contract/posts";
import type { Workspace } from "@townsqr/contract/workspace";
import { useRef, useState } from "react";
import { ChannelIcon } from "#/components/channel-icon.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	ComposerDialog,
	DestinationLabel,
} from "#/features/composer/composer-dialog.tsx";
import { RichEditor } from "#/features/composer/rich-editor.tsx";
import { useEditDraft } from "#/features/composer/use-edit-draft.ts";

export function EditPostDialog({
	workspace,
	post,
	onClosed,
}: {
	workspace: Workspace;
	post: Post;
	onClosed: () => void;
}) {
	const field = useRef<HTMLElement>(null);
	const [open, setOpen] = useState(true);
	const draft = useEditDraft(workspace, post, () => setOpen(false));
	const { send, disabled, changed } = draft;
	const channel = workspace.channels.find((item) => item.id === post.channelId);
	return (
		<ComposerDialog
			title="Edit post"
			destination={
				channel && (
					<DestinationLabel>
						<ChannelIcon
							channel={channel}
							className="size-3.5 shrink-0 text-muted-foreground"
						/>
						<span className="truncate">{channel.name}</span>
					</DestinationLabel>
				)
			}
			field={field}
			open={open}
			locked={send.isPending}
			keepOpen={changed}
			onOpenChange={setOpen}
			onClosed={onClosed}
			onSubmit={() => {
				if (!disabled) send.mutate();
			}}
		>
			<RichEditor
				editing
				size="post"
				draft={draft}
				channelId={post.channelId}
				field={field}
				label="Edit your post"
				placeholder="Edit your post…"
				actions={
					<>
						<Button
							type="button"
							variant="ghost"
							disabled={send.isPending}
							onClick={() => setOpen(false)}
						>
							Cancel
						</Button>
						<Button
							type="submit"
							className="min-w-16 px-3.5"
							disabled={disabled}
							loading={send.isPending}
						>
							Save
						</Button>
					</>
				}
			/>
		</ComposerDialog>
	);
}
