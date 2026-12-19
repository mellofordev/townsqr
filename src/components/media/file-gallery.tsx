import {
	ArrowUpRightIcon,
	DownloadSimpleIcon,
	FileArchiveIcon,
	FileAudioIcon,
	FileIcon,
	FilePdfIcon,
	FileTextIcon,
} from "@phosphor-icons/react";
import { Link, useHydrated } from "@tanstack/react-router";
import { MediaPreview, useMediaViewer } from "#/components/media/preview.tsx";
import { attachmentSource, fileSize } from "#/lib/attachments.ts";
import type { Attachment } from "#/types/attachments.ts";
import type { KnowledgeSource } from "#/types/knowledge.ts";
import type { WorkspaceId } from "#/types/model.ts";

function documentIcon(ext: string) {
	if (ext === "PDF") return FilePdfIcon;
	if (/^(ZIP|GZ|TAR|RAR|7Z)$/.test(ext)) return FileArchiveIcon;
	if (/^(WAV|MP3|M4A|FLAC|OGG)$/.test(ext)) return FileAudioIcon;
	if (/^(DOCX?|TXT|MD|RTF)$/.test(ext)) return FileTextIcon;
	return FileIcon;
}

function DocumentPreview({
	file,
	extension,
}: {
	file: Attachment;
	extension: string;
}) {
	const ext = extension.slice(1).toUpperCase() || "File";
	const Icon = documentIcon(ext);
	return (
		<span className="flex size-full flex-col items-center justify-center gap-2 text-muted-foreground">
			<Icon weight="duotone" className="size-12 text-foreground/65" />
			<span className="text-xs">
				{ext} · {fileSize(file.size)}
			</span>
			<DownloadSimpleIcon className="absolute right-3 bottom-3 size-4 group-hover:text-foreground" />
		</span>
	);
}

export function FileGallery({
	workspaceId,
	sources,
}: {
	workspaceId: WorkspaceId;
	sources: KnowledgeSource[];
}) {
	const hydrated = useHydrated();
	const files = sources.flatMap((source) =>
		source.attachments.map((file) => ({
			file,
			source,
			...attachmentSource(workspaceId, source.id, file),
		})),
	);
	const items = files.flatMap(({ media }) => (media ? [media] : []));
	const { open, viewer } = useMediaViewer(items);
	const tile =
		"group block w-full cursor-pointer rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

	return (
		<>
			<ul className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] sm:gap-x-4 sm:gap-y-6 xl:grid-cols-[repeat(auto-fill,minmax(13rem,1fr))]">
				{files.map(({ file, source, url, media }) => {
					const channel = source.inChannel;
					const parts = file.name.match(/^(.+)(\.[a-z0-9]{1,8})$/i);
					const extension = parts?.[2] ?? "";
					const content = (
						<>
							<span className="ui-control relative block aspect-square w-full overflow-hidden rounded-xl bg-foreground/[0.045] after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:inset-ring after:inset-ring-foreground/[0.06] group-hover:brightness-95 dark:group-hover:brightness-110">
								{media ? (
									<MediaPreview item={media} />
								) : (
									<DocumentPreview file={file} extension={extension} />
								)}
							</span>
							<span
								className="mt-2 flex px-0.5 text-sm font-medium"
								title={file.name}
							>
								<span className="truncate">{parts?.[1] ?? file.name}</span>
								<span className="shrink-0">{extension}</span>
							</span>
						</>
					);
					return (
						<li key={file.id} className="min-w-0">
							{media ? (
								<button
									type="button"
									aria-label={`Open ${file.name}`}
									aria-haspopup="dialog"
									className={tile}
									onClick={() => open(items.indexOf(media))}
								>
									{content}
								</button>
							) : (
								<a
									className={tile}
									href={`${url}&download=1`}
									download={file.name}
									aria-label={`Download ${file.name}`}
								>
									{content}
								</a>
							)}
							<Link
								to="/channels/$channelSlug"
								params={{ channelSlug: channel.slug }}
								search={{ post: source.threadId }}
								hash={source.replyTo ? `comment-${source.id}` : undefined}
								title={
									hydrated
										? `View message by ${source.authoredBy.name} in #${channel.name} · ${source.createdAt.toLocaleDateString()}`
										: undefined
								}
								aria-label={`View ${file.name} in #${channel.name}`}
								className="ui-control inline-flex max-w-full items-center gap-1 rounded px-0.5 py-0.5 align-top text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
							>
								<span className="truncate">#{channel.name}</span>
								<ArrowUpRightIcon className="size-3 shrink-0" />
							</Link>
						</li>
					);
				})}
			</ul>
			{viewer}
		</>
	);
}
