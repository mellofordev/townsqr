import { DownloadSimpleIcon, FileIcon } from "@phosphor-icons/react";
import {
	FileLabel,
	MediaPreview,
	useMediaViewer,
} from "#/components/media/preview.tsx";
import { attachmentSource } from "#/lib/attachments.ts";
import { cn } from "#/lib/utils.ts";
import type { MediaItem } from "#/types/attachments.ts";
import type { WorkspaceId } from "#/types/model.ts";
import type { Post } from "#/types/posts.ts";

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
