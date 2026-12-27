import { useMutation } from "@tanstack/react-query";
import { maxBodyLength } from "@townsqr/contract/model";
import { includesMention, type Post } from "@townsqr/contract/posts";
import { toBody, toContent } from "@townsqr/contract/rich-text";
import type { Workspace } from "@townsqr/contract/workspace";
import { useState } from "react";
import { toast } from "sonner";
import { api } from "#/lib/api.ts";

export function useEditDraft(
	workspace: Workspace,
	post: Post,
	onSaved: () => void,
) {
	const original = post.body ?? "";
	const [body, setBody] = useState(original);
	const [people, setPeople] = useState(post.mentions);
	const send = useMutation({
		mutationFn: () =>
			api.posts.edit({
				organizationId: workspace.id,
				postId: post.id,
				body,
				mentions: people.filter((person) => includesMention(body, person)),
			}),
		onSuccess: () => {
			toast.dismiss("edit-post");
			onSaved();
		},
		onError: () => {
			toast.error("Could not save. Your changes are still here.", {
				id: "edit-post",
			});
		},
	});
	const text = body.trim();
	const changed =
		text !== original && text !== toBody(toContent(original)).trim();
	return {
		workspace,
		body,
		setBody,
		people,
		setPeople,
		send,
		changed,
		disabled:
			!changed ||
			(!text && !post.attachments.length) ||
			body.length > maxBodyLength ||
			send.isPending,
	};
}
