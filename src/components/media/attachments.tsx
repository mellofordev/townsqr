import {
	DownloadSimpleIcon,
	FileIcon,
	PlayIcon,
	XIcon,
} from "@phosphor-icons/react";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "#/components/ui/button.tsx";
import { attachmentSource, fileSize, videoHint } from "#/lib/attachments.ts";
import { cn } from "#/lib/utils.ts";
import {
	type Attachment,
	type DraftFile,
	type MediaItem,
	mediaType,
} from "#/types/attachments.ts";
import type { WorkspaceId } from "#/types/model.ts";
import type { Post } from "#/types/posts.ts";

const MediaViewer = lazy(() => import("#/components/media/media-viewer.tsx"));

function FileLabel({ file }: { file: Pick<Attachment, "name" | "size"> }) {
	return (
		<span className="min-w-0">
			<span className="block truncate text-sm font-medium" title={file.name}>
				{file.name}
			</span>
			<span className="block text-xs text-muted-foreground">
				{fileSize(file.size)}
			</span>
		</span>
	);
}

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

function VideoPreview({ url, className }: { url: string; className: string }) {
	const video = useRef<HTMLVideoElement>(null);
	const [duration, setDuration] = useState(0);
	const [unavailable, setUnavailable] = useState(false);
	// Avoid fetching every clip in a long thread or the hidden feed behind it.
	useEffect(() => {
		const element = video.current;
		if (!element) return;
		const load = () => {
			element.src = `${url}#t=0.1`;
		};
		if (typeof IntersectionObserver === "undefined") return load();
		const observer = new IntersectionObserver(
			([entry]) => {
				if (!entry?.isIntersecting) return;
				observer.disconnect();
				load();
			},
			{ rootMargin: "300px" },
		);
		observer.observe(element);
		return () => observer.disconnect();
	}, [url]);
	if (unavailable)
		return (
			<span className="grid min-h-24 place-items-center p-3 text-sm text-muted-foreground">
				Preview unavailable
			</span>
		);
	return (
		<>
			<video
				ref={video}
				className={className}
				muted
				playsInline
				preload="metadata"
				onError={() => setUnavailable(true)}
				onLoadedMetadata={(e) => {
					const length = e.currentTarget.duration;
					if (Number.isFinite(length))
						setDuration(Math.max(1, Math.round(length)));
				}}
			/>
			<span
				aria-hidden="true"
				className="absolute inset-0 grid place-items-center bg-black/10"
			>
				<span className="grid size-11 place-items-center rounded-full bg-black/55 text-white shadow-sm ring-1 ring-white/20 backdrop-blur-md">
					<PlayIcon weight="fill" className="ml-0.5 size-5" />
				</span>
			</span>
			{duration > 0 && (
				<span
					aria-hidden="true"
					className="absolute right-2 bottom-2 rounded bg-black/60 px-1.5 py-0.5 text-xs font-medium tabular-nums text-white"
				>
					{Math.floor(duration / 60)}:{String(duration % 60).padStart(2, "0")}
				</span>
			)}
		</>
	);
}

export function MediaPreview({
	item,
	className = "size-full object-cover",
}: {
	item: MediaItem;
	className?: string;
}) {
	return item.type.startsWith("video/") ? (
		<VideoPreview url={item.url} className={className} />
	) : (
		<img className={className} src={item.url} alt={item.name} loading="lazy" />
	);
}

export function useMediaViewer(items: MediaItem[]) {
	// Keep the open slideshow in place when new uploads arrive.
	const [viewer, setViewer] = useState<{
		items: MediaItem[];
		index: number;
	} | null>(null);
	return {
		open: (index: number) => setViewer({ items, index }),
		viewer: viewer && (
			<Suspense fallback={null}>
				<MediaViewer {...viewer} dismiss={() => setViewer(null)} />
			</Suspense>
		),
	};
}

function Gallery({ items }: { items: MediaItem[] }) {
	const { open, viewer } = useMediaViewer(items);
	const single = items.length === 1;
	const preview = single
		? "block max-h-[min(22rem,50dvh)] max-w-full object-contain"
		: "size-full object-cover";
	return (
		<>
			<div
				className={cn(
					"relative z-10 max-w-[min(100%,28rem)] overflow-hidden rounded-xl",
					single ? "w-fit" : "grid w-full auto-rows-fr grid-cols-6 gap-1",
					items.length === 2 ? "aspect-[2/1]" : !single && "aspect-[4/3]",
				)}
			>
				{items.map((item, index) => {
					const video = item.type.startsWith("video/");
					return (
						<button
							key={item.url}
							type="button"
							aria-haspopup="dialog"
							aria-label={`Open ${item.name}`}
							onClick={() => open(index)}
							className={cn(
								"ui-control relative block min-h-0 min-w-0 max-w-full cursor-zoom-in overflow-hidden bg-foreground/[0.04] outline-none hover:brightness-95 focus-visible:after:absolute focus-visible:after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring",
								!single &&
									(items.length === 5 && index >= 2
										? "col-span-2"
										: "col-span-3"),
								items.length === 3 && index === 0 && "row-span-2",
								video && "cursor-pointer",
							)}
						>
							<MediaPreview item={item} className={preview} />
						</button>
					);
				})}
			</div>
			{viewer}
		</>
	);
}

export function Attachments({
	workspaceId,
	entry,
}: {
	workspaceId: WorkspaceId;
	entry: Pick<Post, "id" | "attachments">;
}) {
	if (!entry.attachments.length) return null;
	const media: MediaItem[] = [];
	const documents = [];
	for (const file of entry.attachments) {
		const { url, media: item } = attachmentSource(workspaceId, entry.id, file);
		if (item) media.push(item);
		else documents.push({ file, url });
	}
	return (
		<div className="mt-2 flex flex-col items-start gap-2">
			{media.length > 0 && <Gallery items={media} />}
			{documents.length > 0 && (
				<div className="flex max-w-full flex-wrap gap-2">
					{documents.map(({ file, url }) => (
						<a
							key={file.id}
							href={`${url}&download=1`}
							download={file.name}
							aria-label={`Download ${file.name}`}
							className="ui-control relative z-10 flex min-w-0 max-w-[min(100%,18rem)] items-center gap-2 rounded-lg bg-foreground/[0.04] px-3 py-2 hover:bg-foreground/[0.08] focus-visible:ring-2 focus-visible:ring-ring"
						>
							<FileIcon className="size-5 shrink-0 text-muted-foreground" />
							<FileLabel file={file} />
							<DownloadSimpleIcon className="ml-auto size-4 shrink-0 text-muted-foreground" />
						</a>
					))}
				</div>
			)}
		</div>
	);
}
