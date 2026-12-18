import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type DragEvent, useState } from "react";
import { toast } from "sonner";
import { publish, publishWithFiles } from "#/functions/feed.ts";
import { fileError } from "#/lib/attachments.ts";
import { invalidatePosts } from "#/store/query-keys.ts";
import type { DraftFile } from "#/types/attachments.ts";
import type { PostId } from "#/types/model.ts";
import {
	includesMention,
	type Mention,
	type PostTarget,
} from "#/types/posts.ts";
import type { Workspace } from "#/types/workspace.ts";

export function useComposer(
	workspace: Workspace,
	onSent: (id: PostId) => void,
) {
	const [body, setBody] = useState("");
	const [people, setPeople] = useState<Mention[]>([]);
	const [files, setFiles] = useState<DraftFile[]>([]);
	const [preview, setPreview] = useState<string | null>(null);
	const client = useQueryClient();
	const send = useMutation({
		mutationFn: (target: PostTarget) => {
			const mentions = people.filter((person) => includesMention(body, person));
			const message = {
				organizationId: workspace.id,
				target,
				body,
				...(mentions.length ? { mentions } : {}),
			};
			if (!files.length) return publish({ data: message });
			const data = new FormData();
			data.set("message", JSON.stringify(message));
			for (const { file } of files) data.append("file", file);
			return publishWithFiles({ data });
		},
		onSuccess: async (id, target) => {
			setBody("");
			setFiles([]);
			setPreview(null);
			setPeople([]);
			await invalidatePosts(client, workspace.user.id, workspace.id);
			if (target.kind === "channel")
				toast.success("Post published.", { id: "publish" });
			else toast.dismiss("send-comment");
			onSent(id);
		},
		onError: (_, target) => {
			toast.error("Could not send. Your draft is still here.", {
				id: target.kind === "channel" ? "publish" : "send-comment",
			});
		},
	});
	function addFiles(selection: FileList | null) {
		if (!selection?.length || send.isPending) return;
		const next = [
			...files,
			...Array.from(selection, (file) => ({ key: crypto.randomUUID(), file })),
		];
		const error = fileError(next.map((item) => item.file));
		if (error) toast.error(error, { id: "attachment-error" });
		else setFiles(next);
	}
	const formProps = {
		onDragOver: (event: DragEvent<HTMLFormElement>) => {
			if (event.dataTransfer.types.includes("Files")) event.preventDefault();
		},
		onDrop: (event: DragEvent<HTMLFormElement>) => {
			if (!event.dataTransfer.files.length) return;
			event.preventDefault();
			addFiles(event.dataTransfer.files);
		},
	};
	return {
		workspace,
		preview,
		setPreview,
		body,
		setBody,
		people,
		setPeople,
		files,
		addFiles,
		removeFile: (index: number) => {
			setFiles(files.filter((_, i) => i !== index));
		},
		send,
		formProps,
		disabled:
			preview !== null || (!body.trim() && !files.length) || send.isPending,
	};
}
