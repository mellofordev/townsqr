import { FileIcon, PlayIcon, XIcon } from "@phosphor-icons/react";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { FileLabel, MediaViewer } from "#/components/media/preview.tsx";
import { Button } from "#/components/ui/button.tsx";
import { videoHint } from "#/lib/attachments.ts";
import { cn } from "#/lib/utils.ts";
import {
	type DraftFile,
	type MediaItem,
	mediaType,
} from "#/types/attachments.ts";

function localType(file: File) {
	const parsed = mediaType.safeParse(file.type);
	if (parsed.success) return parsed.data;
	if (/\.jpe?g$/i.test(file.name)) return "image/jpeg";
	const image = file.name.match(/\.(png|gif|webp)$/i);
	return image?.[1]
		? mediaType.parse(`image/${image[1].toLowerCase()}`)
		: videoHint(file.name);
}

export function PendingFiles({
	files,
	remove,
	disabled,
	selected,
	select,
}: {
	files: DraftFile[];
	remove: (index: number) => void;
	disabled: boolean;
	selected: string | null;
	select: (key: string | null) => void;
}) {
	// Local previews never upload data. Retain URLs while the same files are
	// in the draft so adding another file doesn't reset the first thumbnail.
	const urls = useRef(new Map<string, MediaItem>());
	const [previews, setPreviews] = useState(new Map<string, MediaItem>());
	useEffect(() => {
		const cache = urls.current;
		return () => {
			for (const item of cache.values()) URL.revokeObjectURL(item.url);
			cache.clear();
		};
	}, []);
	useEffect(() => {
		if (!URL.createObjectURL) return;
		const cache = urls.current;
		for (const [key, item] of cache) {
			if (!files.some((f) => f.key === key)) {
				URL.revokeObjectURL(item.url);
				cache.delete(key);
			}
		}
		for (const { file, key } of files) {
			const type = localType(file);
			if (type && !cache.has(key))
				cache.set(key, {
					name: file.name,
					type,
					url: URL.createObjectURL(file),
				});
		}
		setPreviews(new Map(cache));
	}, [files]);
	const items = useMemo(() => Array.from(previews.values()), [previews]);
	const index = selected ? Array.from(previews.keys()).indexOf(selected) : -1;
	return (
		<>
			<div
				data-corner="bottom-left"
				className="flex shrink-0 gap-2 overflow-x-auto px-1 py-1.5"
			>
				{files.map(({ key, file }, i) => {
					const item = previews.get(key);
					const dismiss = (
						<Button
							type="button"
							variant="ghost"
							size="icon-xs"
							aria-label={`Remove ${file.name}`}
							disabled={disabled}
							onClick={() => remove(i)}
							className={
								item
									? "absolute top-1 right-1 bg-black/60 text-white hover:bg-black/80 hover:text-white"
									: undefined
							}
						>
							<XIcon />
						</Button>
					);
					if (!item)
						return (
							<div
								key={key}
								className="flex max-w-[min(100%,15rem)] shrink-0 items-center gap-2 rounded-lg bg-background/60 p-1.5 pr-1 shadow-[inset_0_0_0_1px_var(--panel-ring)]"
							>
								<FileIcon className="ml-1 size-5 shrink-0 text-muted-foreground" />
								<FileLabel file={file} />
								{dismiss}
							</div>
						);
					const video = item.type.startsWith("video/");
					return (
						<div key={key} className="relative size-16 shrink-0">
							<button
								type="button"
								className={cn(
									"relative block size-full overflow-hidden rounded-lg bg-foreground/5 outline-none focus-visible:ring-2 focus-visible:ring-ring",
									video ? "cursor-pointer" : "cursor-zoom-in",
								)}
								aria-label={`Preview ${file.name}`}
								aria-haspopup="dialog"
								disabled={disabled}
								onClick={() => select(key)}
							>
								{video ? (
									<>
										<video
											muted
											playsInline
											preload="metadata"
											className="size-full object-cover"
											src={item.url}
										/>
										<span className="absolute bottom-1 left-1 grid size-5 place-items-center rounded-full bg-black/60 text-white">
											<PlayIcon weight="fill" className="size-3" />
										</span>
									</>
								) : (
									<img
										className="size-full object-cover"
										src={item.url}
										alt={file.name}
									/>
								)}
							</button>
							{dismiss}
						</div>
					);
				})}
			</div>
			{index >= 0 && (
				<Suspense fallback={null}>
					<MediaViewer
						items={items}
						index={index}
						dismiss={() => select(null)}
					/>
				</Suspense>
			)}
		</>
	);
}
