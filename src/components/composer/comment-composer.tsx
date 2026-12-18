import { ArrowBendUpLeftIcon, ArrowUpIcon, XIcon } from "@phosphor-icons/react";
import type { RefObject } from "react";
import { MessageEditor } from "#/components/composer/message-editor.tsx";
import { Button } from "#/components/ui/button.tsx";
import { useComposer } from "#/hooks/use-composer.ts";
import type { PostId } from "#/types/model.ts";
import type { Post } from "#/types/posts.ts";
import type { Workspace } from "#/types/workspace.ts";

export function CommentComposer({
	workspace,
	root,
	parent,
	field,
	cancel,
	onSent,
	inline = false,
}: {
	workspace: Workspace;
	root: Post;
	parent: Post;
	field: RefObject<HTMLTextAreaElement | null>;
	cancel: () => void;
	onSent: (id: PostId) => void;
	inline?: boolean;
}) {
	const nested = parent.id !== root.id;
	const draft = useComposer(workspace, onSent);
	const { send, disabled } = draft;
	return (
		<form
			{...draft.formProps}
			className="ui-control rounded-2xl bg-(--field) p-2 shadow-[inset_0_0_0_1px_var(--panel-ring)] focus-within:bg-(--field-focus) focus-within:ring-1 focus-within:ring-foreground/15"
			onSubmit={(event) => {
				event.preventDefault();
				if (!disabled) send.mutate({ kind: "reply", parentId: parent.id });
			}}
		>
			{nested && !inline && (
				<div className="flex min-w-0 items-center gap-1.5 pl-2 text-xs text-muted-foreground">
					<ArrowBendUpLeftIcon className="size-3.5 shrink-0" />
					<span className="truncate">Replying to {parent.authorName}</span>
					<Button
						variant="ghost"
						type="button"
						size="icon-xs"
						className="ml-auto"
						aria-label="Cancel reply"
						disabled={send.isPending}
						onClick={cancel}
					>
						<XIcon />
					</Button>
				</div>
			)}
			<MessageEditor
				draft={draft}
				channelId={parent.channelId}
				field={field}
				label={nested ? "Write a reply" : "Write a comment"}
				placeholder={
					inline
						? `Reply to ${parent.authorName}…`
						: nested
							? "Write a reply…"
							: "Write a comment…"
				}
				onEscape={nested && !send.isPending ? cancel : undefined}
				actions={
					<>
						{inline && (
							<Button
								type="button"
								variant="ghost"
								size="icon"
								aria-label="Cancel reply"
								disabled={send.isPending}
								className="text-muted-foreground"
								onClick={cancel}
							>
								<XIcon />
							</Button>
						)}
						<Button
							type="submit"
							size="icon"
							disabled={disabled}
							aria-label={nested ? "Send reply" : "Send comment"}
							loading={send.isPending}
						>
							<ArrowUpIcon />
						</Button>
					</>
				}
			/>
		</form>
	);
}
