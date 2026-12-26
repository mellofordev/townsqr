import type { Attachment } from "@townsqr/contract/attachments";
import { fileSize } from "@townsqr/contract/attachments";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { PlayIcon } from "#/components/icons.tsx";
import type { MediaItem } from "#/lib/media.ts";

export const MediaViewer = lazy(
	() => import("#/components/media/media-viewer.tsx"),
);

export function FileLabel({
	file,
}: {
	file: Pick<Attachment, "name" | "size">;
}) {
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
	// A removal can be a permission change. Dismiss the whole slideshow
	// before the lightbox renders or preloads an inaccessible slide.
	if (viewer) {
		const visible = new Set(items.map((item) => item.url));
		if (viewer.items.some((item) => !visible.has(item.url))) setViewer(null);
	}
	return {
		open: (index: number) => setViewer({ items, index }),
		viewer: viewer && (
			<Suspense fallback={null}>
				<MediaViewer {...viewer} dismiss={() => setViewer(null)} />
			</Suspense>
		),
	};
}
