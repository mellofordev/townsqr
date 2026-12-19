import { CameraIcon } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { useRef } from "react";
import { toast } from "sonner";
import { Avatar, WorkspaceAvatar } from "#/components/avatar.tsx";
import { SettingsRow } from "#/components/settings/layout.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "#/components/ui/tooltip.tsx";

type Kind = "photo" | "logo";

// Center-crop both pictures to fill the circular avatar. PNG preserves logo alpha.
export async function thumbnail(file: File, kind: Kind) {
	if (!["image/png", "image/jpeg", "image/webp"].includes(file.type))
		throw new Error("Choose a PNG, JPEG or WebP image.");
	if (file.size > 10 * 1024 * 1024)
		throw new Error("Choose an image under 10 MB.");
	const bitmap = await createImageBitmap(file).catch(() => {
		throw new Error("This image couldn’t be opened. Try another.");
	});
	const canvas = document.createElement("canvas");
	canvas.width = canvas.height = 256;
	try {
		const ctx = canvas.getContext("2d");
		if (!ctx) throw new Error("Couldn’t resize this image.");
		const { width, height } = bitmap;
		const size = Math.min(width, height);
		if (kind === "photo") {
			ctx.fillStyle = "#fff";
			ctx.fillRect(0, 0, 256, 256);
		}
		ctx.drawImage(
			bitmap,
			(width - size) / 2,
			(height - size) / 2,
			size,
			size,
			0,
			0,
			256,
			256,
		);
	} finally {
		bitmap.close();
	}
	return new Promise<Blob>((resolve, reject) =>
		canvas.toBlob(
			(blob) =>
				blob ? resolve(blob) : reject(new Error("Couldn’t resize this image.")),
			kind === "logo" ? "image/png" : "image/jpeg",
			0.9,
		),
	);
}

export function PictureEditor({
	kind,
	name,
	image,
	onSave,
}: {
	kind: Kind;
	name: string;
	image?: string;
	onSave: (image: File | null) => Promise<void>;
}) {
	const label = kind === "logo" ? "Workspace logo" : "Profile picture";
	const picker = useRef<HTMLInputElement>(null);
	const update = useMutation({
		mutationFn: async (file: File | null) => {
			const image = file
				? new File(
						[await thumbnail(file, kind)],
						kind === "logo" ? "logo.png" : "avatar.jpg",
						{ type: kind === "logo" ? "image/png" : "image/jpeg" },
					)
				: null;
			await onSave(image).catch(() => {
				throw new Error(`Couldn’t update the ${kind}. Try again.`);
			});
		},
		onMutate: () => toast.loading(`Updating ${label.toLowerCase()}…`),
		onSuccess: (_, file, id) => {
			toast.success(`${label} ${file ? "updated" : "removed"}.`, { id });
		},
		onError: (cause, _, id) => {
			toast.error(cause.message, { id });
		},
		gcTime: 0,
	});
	const action = image ? `Change ${kind}` : `Upload ${kind}`;
	return (
		<SettingsRow
			title={kind === "logo" ? "Logo" : label}
			description="Recommended size is 256 × 256 px."
		>
			<div className="flex items-center gap-3">
				<input
					ref={picker}
					type="file"
					aria-label={label}
					accept="image/jpeg,image/png,image/webp"
					hidden
					onChange={(event) => {
						const file = event.currentTarget.files?.[0];
						event.currentTarget.value = "";
						if (file) update.mutate(file);
					}}
				/>
				{image && (
					<Button
						variant="ghost"
						size="sm"
						className="text-muted-foreground"
						disabled={update.isPending}
						onClick={() => update.mutate(null)}
					>
						Remove {kind}
					</Button>
				)}
				<Tooltip>
					<TooltipTrigger
						className="group relative shrink-0 cursor-pointer rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
						aria-label={action}
						onClick={() => picker.current?.click()}
						disabled={update.isPending}
						aria-busy={update.isPending}
					>
						{kind === "logo" ? (
							<WorkspaceAvatar
								workspace={{ name, logo: image }}
								className="size-11 text-[15px]"
							/>
						) : (
							<Avatar
								name={name}
								image={image}
								className="size-11 text-[15px]"
							/>
						)}
						<span className="absolute -right-0.5 -bottom-0.5 grid size-5 place-items-center rounded-full bg-popover text-muted-foreground shadow-(--float) group-hover:text-foreground">
							<CameraIcon size={12} />
						</span>
					</TooltipTrigger>
					<TooltipContent>{action}</TooltipContent>
				</Tooltip>
			</div>
		</SettingsRow>
	);
}
