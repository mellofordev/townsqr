import {
	ArrowsInSimpleIcon,
	ArrowsOutSimpleIcon,
	CaretLeftIcon,
	CaretRightIcon,
	DownloadSimpleIcon,
	MagnifyingGlassMinusIcon,
	MagnifyingGlassPlusIcon,
	XIcon,
} from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import Lightbox, {
	type Slide,
	useLightboxState,
} from "yet-another-react-lightbox";
import Download from "yet-another-react-lightbox/plugins/download";
import Fullscreen from "yet-another-react-lightbox/plugins/fullscreen";
import type {} from "yet-another-react-lightbox/plugins/video";
import Zoom from "yet-another-react-lightbox/plugins/zoom";
import { VideoPlayer } from "#/components/media/video-player.tsx";
import { isKeyboardInput } from "#/hooks/use-keyboard-input.ts";
import "yet-another-react-lightbox/styles.css";
import "./media-viewer.css";
import type { MediaItem } from "#/types/attachments.ts";

function MediaTitle({ items }: { items: MediaItem[] }) {
	const { currentIndex } = useLightboxState();
	return (
		<div className="ui-media-title pointer-events-none absolute left-4 flex items-center gap-3 text-sm text-white/90 sm:left-6">
			{items.length > 1 && (
				<span className="shrink-0 text-xs tabular-nums text-white/65">
					{currentIndex + 1} / {items.length}
				</span>
			)}
			<span className="truncate font-medium">{items[currentIndex]?.name}</span>
		</div>
	);
}

export default function MediaViewer({
	items,
	index,
	dismiss,
}: {
	items: MediaItem[];
	index: number;
	dismiss: () => void;
}) {
	const [keyboard] = useState(isKeyboardInput);
	const [motion] = useState(() => {
		const tokens = getComputedStyle(document.documentElement);
		// Production CSS can shorten 220ms to .22s. The lightbox expects ms.
		const duration = (key: string) => {
			const value = tokens.getPropertyValue(key).trim();
			return (
				(Number.parseFloat(value) || 0) * (value.endsWith("ms") ? 1 : 1000)
			);
		};
		const ease = tokens.getPropertyValue("--ui-ease-out").trim();
		return {
			fade: keyboard ? 0 : duration("--ui-dialog"),
			navigation: 0,
			swipe: duration("--ui-sheet"),
			zoom: keyboard ? 0 : duration("--ui-popup"),
			easing: { fade: ease, swipe: ease, navigation: ease },
		};
	});
	// Keep slides stable while live feed updates re-render the conversation.
	const slides = useMemo(
		() =>
			items.map<Slide>(({ url, name, type }) => {
				const download = {
					url: url.startsWith("blob:") ? url : `${url}&download=1`,
					filename: name,
				};
				return type.startsWith("video/")
					? { type: "video", sources: [{ src: url, type }], download }
					: { src: url, alt: name, download };
			}),
		[items],
	);
	return (
		<Lightbox
			open
			index={index}
			close={dismiss}
			on={{
				exiting: () => {
					if (isKeyboardInput()) dismiss();
				},
			}}
			className={
				keyboard ? "ui-media-viewer ui-media-instant" : "ui-media-viewer"
			}
			labels={{
				Lightbox: "Media viewer",
				"Photo gallery": "Media gallery",
			}}
			plugins={[Zoom, Download, Fullscreen]}
			toolbar={{ buttons: ["zoom", "fullscreen", "download", "close"] }}
			slides={slides}
			animation={motion}
			controller={{ closeOnBackdropClick: true, closeOnPullDown: true }}
			carousel={{ finite: true, preload: 1, padding: 0 }}
			zoom={{ maxZoomPixelRatio: 4, doubleClickMaxStops: 2 }}
			render={{
				controls: () => <MediaTitle items={items} />,
				slide: ({ slide, offset, rect }) =>
					slide.type === "video" && slide.sources[0] ? (
						<VideoPlayer
							key={slide.sources[0].src}
							name={
								typeof slide.download === "object"
									? slide.download.filename
									: "Video"
							}
							src={slide.sources[0].src}
							rect={rect}
							active={offset === 0}
						/>
					) : undefined,
				iconClose: () => <XIcon />,
				iconPrev: () => <CaretLeftIcon />,
				iconNext: () => <CaretRightIcon />,
				iconDownload: () => <DownloadSimpleIcon />,
				iconEnterFullscreen: () => (
					<ArrowsOutSimpleIcon className="ui-media-fullscreen" />
				),
				iconExitFullscreen: () => <ArrowsInSimpleIcon />,
				iconZoomIn: () => <MagnifyingGlassPlusIcon className="ui-media-zoom" />,
				iconZoomOut: () => (
					<MagnifyingGlassMinusIcon className="ui-media-zoom" />
				),
				iconError: () => (
					<span className="text-sm text-white/80">Preview unavailable</span>
				),
				...(items.length === 1
					? { buttonPrev: () => null, buttonNext: () => null }
					: {}),
			}}
		/>
	);
}
