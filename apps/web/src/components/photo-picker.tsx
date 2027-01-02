import { useMutation } from "@tanstack/react-query";
import { type ComponentProps, useRef } from "react";
import { toast } from "sonner";
import { Avatar } from "#/components/avatar.tsx";
import { CameraIcon } from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import { thumbnail } from "#/lib/thumbnail.ts";

export function usePhotoPicker(onPick: (photo: File) => void) {
	const input = useRef<HTMLInputElement>(null);
	const prepare = useMutation({
		mutationFn: async (file: File) =>
			new File([await thumbnail(file, "photo")], "avatar.jpg", {
				type: "image/jpeg",
			}),
		onSuccess: onPick,
		onError: (cause) => {
			toast.error(
				cause instanceof Error ? cause.message : "Could not use this image.",
				{ id: "photo-picker" },
			);
		},
	});
	return {
		pending: prepare.isPending,
		open: () => input.current?.click(),
		field: (
			<input
				ref={input}
				type="file"
				accept="image/png,image/jpeg,image/webp"
				hidden
				onChange={(event) => {
					const file = event.target.files?.[0];
					event.target.value = "";
					if (file) prepare.mutate(file);
				}}
			/>
		),
	};
}

export function PhotoButton({
	label,
	picker,
	disabled,
	...avatar
}: {
	label: string;
	picker: Pick<ReturnType<typeof usePhotoPicker>, "open" | "pending">;
	disabled?: boolean;
} & Pick<ComponentProps<typeof Avatar>, "name" | "image" | "agent">) {
	return (
		<Button
			variant="ghost"
			size="icon-lg"
			aria-label={label}
			className="group/photo relative size-10 shrink-0 overflow-hidden p-0 pointer-coarse:size-11"
			loading={picker.pending}
			disabled={disabled}
			onClick={picker.open}
		>
			<Avatar {...avatar} className="size-10 text-xs pointer-coarse:size-11" />
			<span className="absolute inset-0 grid place-items-center rounded-full bg-black/45 text-white opacity-0 transition-opacity group-hover/photo:opacity-100 group-focus-visible/photo:opacity-100">
				<CameraIcon size={16} />
			</span>
		</Button>
	);
}
