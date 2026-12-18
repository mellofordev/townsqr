// @vitest-environment jsdom
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { Attachments } from "#/components/media/attachments.tsx";
import { FileGallery } from "#/components/media/file-gallery.tsx";
import { PendingFiles } from "#/components/media/pending-files.tsx";
import type { MediaItem } from "#/types/attachments.ts";
import { channelId, postId, workspaceId } from "#/types/model.ts";

vi.mock("#/components/media/media-viewer.tsx", () => ({
	default: ({
		items,
		index,
		dismiss,
	}: {
		items: MediaItem[];
		index: number;
		dismiss: () => void;
	}) => (
		<button type="button" onClick={dismiss}>
			Viewing {items[index]?.name} of {items.length}
		</button>
	),
}));
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});
const entry = {
	id: postId.parse(7),
	attachments: [
		{
			id: "photo",
			name: "mountains.png",
			size: 18452,
			preview: "image/png" as const,
		},
		{ id: "doc", name: "notes.txt", size: 6, preview: null },
		{
			id: "video",
			name: "sample.webm",
			size: 48233,
			preview: "video/webm" as const,
		},
	],
};
test("message media opens a gallery at the selected item without inline file details", async () => {
	render(<Attachments workspaceId={workspaceId.parse("team")} entry={entry} />);
	expect(screen.queryByText("mountains.png")).toBeNull();
	expect(screen.queryByText("sample.webm")).toBeNull();
	expect(screen.queryByText(/ KB/)).toBeNull();
	expect(screen.getAllByRole("link")).toHaveLength(1);
	expect(
		screen
			.getByRole("link", { name: "Download notes.txt" })
			.getAttribute("href"),
	).toBe("/api/attachments?workspace=team&post=7&file=doc&download=1");
	const play = screen.getByRole("button", { name: "Open sample.webm" });
	expect(play.querySelector("video")?.autoplay).toBe(false);
	fireEvent.click(play);
	fireEvent.click(await screen.findByText("Viewing sample.webm of 2"));
	expect(screen.queryByText(/Viewing/)).toBeNull();
	fireEvent.click(screen.getByRole("button", { name: "Open mountains.png" }));
	expect(await screen.findByText("Viewing mountains.png of 2")).toBeTruthy();
});

test("Files gives each attachment a tile and browses media across posts and replies", async () => {
	vi.spyOn(window, "scrollTo").mockImplementation(() => {});
	const post = {
		...entry,
		threadId: entry.id,
		replyTo: null,
		href: "/channels/updates?post=7",
		body: "Hidden message",
		authoredBy: { name: "Jo", memberId: "jo" },
		createdAt: new Date(),
		inChannel: { id: channelId.parse("c1"), slug: "updates", name: "Updates" },
		mentions: [],
		taggedPeople: [],
	};
	const reply = {
		...post,
		id: postId.parse(10),
		replyTo: entry.id,
		href: "/channels/updates?post=7#comment-10",
		attachments: [
			{ id: "movie", name: "earlier.mov", preview: null, size: 42 },
		],
	};
	const router = createRouter({
		routeTree: createRootRoute({
			component: () => (
				<FileGallery
					workspaceId={workspaceId.parse("team")}
					sources={[reply, post]}
				/>
			),
		}),
		history: createMemoryHistory({ initialEntries: ["/files"] }),
	});
	render(<RouterProvider router={router} />);
	expect(await screen.findAllByRole("listitem")).toHaveLength(4);
	expect(screen.queryByText("Jo")).toBeNull();
	expect(screen.queryByText("Hidden message")).toBeNull();
	expect(
		screen.getByLabelText("View earlier.mov in #Updates").getAttribute("href"),
	).toBe(reply.href);
	expect(
		screen
			.getByLabelText("View mountains.png in #Updates")
			.getAttribute("href"),
	).toBe(post.href);
	expect(screen.getByLabelText("Download notes.txt").getAttribute("href")).toBe(
		"/api/attachments?workspace=team&post=7&file=doc&download=1",
	);
	fireEvent.click(screen.getByLabelText("Open earlier.mov"));
	fireEvent.click(await screen.findByText("Viewing earlier.mov of 3"));
	fireEvent.click(screen.getByLabelText("Open sample.webm"));
	expect(await screen.findByText("Viewing sample.webm of 3")).toBeTruthy();
});

test("draft previews share the gallery, exclude documents and release local URLs", async () => {
	const create = vi.fn((file: File) => `blob:${file.name}`);
	const revoke = vi.fn();
	vi.stubGlobal(
		"URL",
		class extends URL {
			static override createObjectURL = create;
			static override revokeObjectURL = revoke;
		},
	);
	function Draft() {
		const [selected, select] = useState<string | null>(null);
		const [files, setFiles] = useState(() =>
			entry.attachments.map(({ id, name, preview }) => ({
				key: id,
				file: new File(["data"], name, { type: preview ?? "text/plain" }),
			})),
		);
		return (
			<PendingFiles
				files={files}
				selected={selected}
				select={select}
				disabled={false}
				remove={(index) => setFiles(files.filter((_, i) => i !== index))}
			/>
		);
	}
	const { unmount } = render(<Draft />);
	expect(screen.queryByLabelText("Preview notes.txt")).toBeNull();
	fireEvent.click(screen.getByLabelText("Preview sample.webm"));
	fireEvent.click(await screen.findByText("Viewing sample.webm of 2"));
	expect(revoke).not.toHaveBeenCalled();
	fireEvent.click(screen.getByLabelText("Remove sample.webm"));
	expect(screen.queryByText(/Viewing/)).toBeNull();
	expect(revoke).toHaveBeenCalledWith("blob:sample.webm");
	fireEvent.click(screen.getByLabelText("Preview mountains.png"));
	expect(await screen.findByText("Viewing mountains.png of 1")).toBeTruthy();
	expect(create).toHaveBeenCalledTimes(2);
	unmount();
	expect(revoke).toHaveBeenCalledWith("blob:mountains.png");
	expect(revoke).toHaveBeenCalledTimes(2);
});

test("Files drops revoked media from an open viewer when another channel still has files", async () => {
	vi.spyOn(window, "scrollTo").mockImplementation(() => {});
	const sources = ["general", "other", "latest"].map((slug, i) => ({
		id: postId.parse(i + 1),
		threadId: postId.parse(i + 1),
		replyTo: null,
		body: "Photo",
		href: `/channels/${slug}?post=${i + 1}`,
		authoredBy: { name: "Jo", memberId: "jo" },
		createdAt: new Date(),
		attachments: [
			{
				id: `document${i}`,
				name: `${slug}.png`,
				preview: "image/png" as const,
				size: 24,
			},
		],
		inChannel: { id: channelId.parse(slug), slug, name: slug },
		mentions: [],
		taggedPeople: [],
	}));
	function Gallery() {
		const [visible, setVisible] = useState(sources.slice(0, 2));
		return (
			<>
				<button type="button" onClick={() => setVisible(sources)}>
					New upload
				</button>
				<button type="button" onClick={() => setVisible(sources.slice(1))}>
					Refresh permissions
				</button>
				<FileGallery
					workspaceId={workspaceId.parse("team")}
					sources={visible}
				/>
			</>
		);
	}
	const router = createRouter({
		routeTree: createRootRoute({ component: Gallery }),
		history: createMemoryHistory({ initialEntries: ["/files"] }),
	});
	render(<RouterProvider router={router} />);
	fireEvent.click(
		await screen.findByRole("button", { name: "Open general.png" }),
	);
	await screen.findByText("Viewing general.png of 2");
	fireEvent.click(screen.getByText("New upload"));
	expect(screen.getByTitle("latest.png")).toBeTruthy();
	expect(screen.getByText("Viewing general.png of 2")).toBeTruthy();
	fireEvent.click(screen.getByText("Refresh permissions"));
	expect(screen.queryByTitle("general.png")).toBeNull();
	expect(screen.getByTitle("other.png")).toBeTruthy();
	expect(screen.queryByText(/Viewing/)).toBeNull();
	fireEvent.click(screen.getByText("New upload"));
	expect(screen.queryByText(/Viewing/)).toBeNull();
});
