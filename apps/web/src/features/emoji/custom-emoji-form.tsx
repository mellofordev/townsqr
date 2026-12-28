import { useMutation, useQueryClient } from "@tanstack/react-query";
import { customEmojiOptions } from "@townsqr/client/emoji";
import { type CustomEmoji, customEmojiName } from "@townsqr/contract/emoji";
import { useEffect, useRef, useState } from "react";
import { PlusIcon } from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Label } from "#/components/ui/label.tsx";
import { api } from "#/lib/api.ts";
import { thumbnail } from "#/lib/thumbnail.ts";
import { useWorkspace } from "#/store/workspace.ts";

function suggestedName(file: File) {
	return file.name
		.replace(/\.[^.]+$/, "")
		.toLowerCase()
		.replace(/[^a-z0-9_-]+/g, "_")
		.replace(/^_+|_+$/g, "")
		.slice(0, 32);
}

export function CustomEmojiForm({
	onDone,
	onCancel,
}: {
	onDone: (emoji: CustomEmoji) => void;
	onCancel: () => void;
}) {
	const workspace = useWorkspace();
	const client = useQueryClient();
	const input = useRef<HTMLInputElement>(null);
	const [image, setImage] = useState<{ file: File; url: string } | null>(null);
	const [name, setName] = useState("");
	const [problem, setProblem] = useState<string | null>(null);
	useEffect(
		() => () => {
			if (image) URL.revokeObjectURL(image.url);
		},
		[image],
	);
	const parsed = customEmojiName.safeParse(name);
	const save = useMutation({
		mutationFn: () => {
			if (!image || !parsed.success) throw new Error("Choose an image.");
			return api.emoji.add({
				organizationId: workspace.id,
				name: parsed.data,
				image: image.file,
			});
		},
		onSuccess: (emoji) => {
			client.setQueryData(
				customEmojiOptions(api, workspace).queryKey,
				(items = []) =>
					[...items, emoji].sort((a, b) => a.name.localeCompare(b.name)),
			);
			onDone(emoji);
		},
		onError: (error) => setProblem(error.message),
	});
	async function choose(file: File | undefined) {
		if (!file) return;
		setProblem(null);
		try {
			const blob = await thumbnail(file, "emoji");
			const resized = new File([blob], "emoji.png", { type: "image/png" });
			setImage({ file: resized, url: URL.createObjectURL(resized) });
			setName((typed) => typed || suggestedName(file));
		} catch (error) {
			setProblem(error instanceof Error ? error.message : String(error));
		}
	}
	return (
		<form
			aria-label="Add custom emoji"
			className="flex flex-col gap-3 px-1 pt-3"
			onSubmit={(event) => {
				event.preventDefault();
				event.stopPropagation();
				if (image && parsed.success) save.mutate();
			}}
		>
			<div className="flex items-center gap-3">
				<Button
					type="button"
					variant="outline"
					className="size-16 rounded-xl text-muted-foreground"
					aria-label={image ? "Change image" : "Choose image"}
					onClick={() => input.current?.click()}
				>
					{image ? (
						<img src={image.url} alt="" className="size-10 object-contain" />
					) : (
						<PlusIcon className="size-5" />
					)}
				</Button>
				<div className="min-w-0 text-sm">
					<p className="font-medium">Upload an image</p>
					<p className="text-xs text-muted-foreground">
						Square images work best. PNG, JPEG, GIF or WebP.
					</p>
				</div>
				<input
					ref={input}
					hidden
					type="file"
					accept="image/png,image/jpeg,image/gif,image/webp"
					aria-label="Emoji image"
					onChange={(event) => {
						void choose(event.currentTarget.files?.[0]);
						event.currentTarget.value = "";
					}}
				/>
			</div>
			<Label className="flex-col items-start">
				Name
				<Input
					value={name}
					onChange={(event) => {
						setName(event.target.value);
						setProblem(null);
					}}
					placeholder="party_parrot"
					maxLength={32}
					className="h-8 font-normal"
				/>
			</Label>
			{(problem || (name && !parsed.success)) && (
				<p role="alert" className="text-xs text-destructive">
					{problem ?? parsed.error?.issues[0]?.message}
				</p>
			)}
			<div className="flex justify-end gap-1.5">
				<Button type="button" size="sm" variant="ghost" onClick={onCancel}>
					Cancel
				</Button>
				<Button
					type="submit"
					size="sm"
					loading={save.isPending}
					disabled={!image || !parsed.success}
				>
					Add emoji
				</Button>
			</div>
		</form>
	);
}
