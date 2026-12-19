import { type Ref, useState } from "react";
import { cn } from "#/lib/utils.ts";

function fitWorkspaceLogo(image: HTMLImageElement | null) {
	if (!image) return;
	// On a direct page load the browser can finish the image before hydration.
	if (image.complete) return coverLegacyLogo(image);
	const loaded = () => coverLegacyLogo(image);
	image.addEventListener("load", loaded, { once: true });
	return () => image.removeEventListener("load", loaded);
}

// Older uploads were centered on a transparent 256px square with the
// rectangle's diagonal fitted to the circle. Only undo that specific inset.
function coverLegacyLogo(image: HTMLImageElement) {
	const size = 256;
	if (image.naturalWidth !== size || image.naturalHeight !== size) return;
	const canvas = document.createElement("canvas");
	canvas.width = canvas.height = size;
	const context = canvas.getContext("2d");
	if (!context) return;
	context.drawImage(image, 0, 0);
	const { data } = context.getImageData(0, 0, size, size);
	let x = size;
	let y = size;
	for (let i = 0; i < size * size; i++) {
		if (!data[i * 4 + 3]) continue;
		const col = i % size;
		const row = Math.floor(i / size);
		x = Math.min(x, col, size - 1 - col);
		y = Math.min(y, row, size - 1 - row);
		if (!x && !y) return;
	}
	const width = size - 2 * x;
	const height = size - 2 * y;
	const side = Math.min(width, height);
	if (
		side > 2 &&
		width !== height &&
		Math.abs(Math.hypot(width, height) - size) <= 3
	)
		image.style.scale = String(size / (side - 2));
}

export function WorkspaceAvatar({
	workspace,
	className,
}: {
	workspace: { name: string; logo?: string };
	className?: string;
}) {
	return (
		<Avatar
			name={Array.from(workspace.name)[0] ?? ""}
			image={workspace.logo}
			imageRef={fitWorkspaceLogo}
			className={cn(
				"overflow-hidden rounded-full bg-foreground/10 text-foreground/80",
				className,
			)}
		/>
	);
}

export function Avatar({
	name,
	image,
	small = false,
	className,
	imageRef,
}: {
	name: string;
	image?: string;
	small?: boolean;
	className?: string;
	imageRef?: Ref<HTMLImageElement>;
}) {
	const [failed, setFailed] = useState<string>();
	const initials = name
		.trim()
		.split(/\s+/)
		.slice(0, 2)
		.map((part) => Array.from(part)[0])
		.join("")
		.toUpperCase();
	return (
		<span
			aria-hidden="true"
			className={cn(
				"relative grid shrink-0 place-items-center rounded-full bg-foreground/[0.07] font-semibold text-foreground/70 dark:bg-foreground/10",
				small ? "size-6 text-[10px]" : "size-8 text-[11px]",
				className,
			)}
		>
			{image && image !== failed ? (
				<img
					key={image}
					src={image}
					alt=""
					className="absolute inset-0 size-full rounded-[inherit] object-cover"
					ref={imageRef}
					onError={() => setFailed(image)}
				/>
			) : (
				initials
			)}
		</span>
	);
}
