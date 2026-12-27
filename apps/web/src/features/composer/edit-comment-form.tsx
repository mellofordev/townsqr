import type { Post } from "@townsqr/contract/posts";
import type { Workspace } from "@townsqr/contract/workspace";
import { useRef } from "react";
import { Button } from "#/components/ui/button.tsx";
import { RichEditor } from "#/features/composer/rich-editor.tsx";
import { useEditDraft } from "#/features/composer/use-edit-draft.ts";

export function EditCommentForm({
	workspace,
	comment,
	onClose,
}: {
	workspace: Workspace;
	comment: Post;
	onClose: () => void;
}) {
	const field = useRef<HTMLElement>(null);
	const draft = useEditDraft(workspace, comment, onClose);
	const { send, disabled, changed } = draft;
	return (
		<form
			aria-label="Edit comment"
			className="ui-control relative z-10 mt-1 rounded-2xl bg-(--field) p-2 shadow-[inset_0_0_0_1px_var(--panel-ring)] focus-within:bg-(--field-focus) focus-within:ring-1 focus-within:ring-foreground/15"
			onSubmit={(event) => {
				event.preventDefault();
				if (!disabled) send.mutate();
			}}
		>
			<RichEditor
				editing
				size="comment"
				draft={draft}
				channelId={comment.channelId}
				field={field}
				label="Edit your comment"
				placeholder="Edit your comment…"
				onEscape={changed ? undefined : onClose}
				actions={
					<>
						<Button
							type="button"
							variant="ghost"
							size="sm"
							disabled={send.isPending}
							onClick={onClose}
						>
							Cancel
						</Button>
						<Button
							type="submit"
							size="sm"
							disabled={disabled}
							loading={send.isPending}
						>
							Save
						</Button>
					</>
				}
			/>
		</form>
	);
}
