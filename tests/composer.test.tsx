// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { CommentComposer } from "#/components/composer/comment-composer.tsx";
import { NewPostDialog } from "#/components/composer/new-post-dialog.tsx";
import { Toaster } from "#/components/ui/sonner.tsx";
import { findPeople, publish, publishWithFiles } from "#/functions/feed.ts";
import { channelId, postId, workspaceId } from "#/types/model.ts";
import type { Post } from "#/types/posts.ts";
import type { Channel, Workspace } from "#/types/workspace.ts";

vi.mock("#/functions/feed.ts", () => ({
	publish: vi.fn(),
	findPeople: vi.fn(),
	publishWithFiles: vi.fn(),
}));

const design = {
	id: channelId.parse("d"),
	name: "Design",
	slug: "design",
	restricted: true,
};
const general = {
	id: channelId.parse("g"),
	name: "General",
	slug: "general",
	restricted: false,
};
const workspace: Workspace = {
	id: workspaceId.parse("studio"),
	name: "Studio",
	user: { id: "user", name: "Jo", email: "jo@example.com" },
	role: "member",
	canManageWorkspace: false,
	inviteCode: null,
	channels: [design, general],
	choices: [],
};

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

function compose(channel: Channel | null) {
	const onPosted = vi.fn();
	render(
		<QueryClientProvider client={new QueryClient()}>
			<NewPostDialog
				channel={channel}
				workspace={workspace}
				open
				onOpenChange={vi.fn()}
				onPosted={onPosted}
			/>
			<Toaster theme="light" />
		</QueryClientProvider>,
	);
	return onPosted;
}

test("expanding and restoring the composer preserves the draft and channel", async () => {
	compose(null);
	const field = await screen.findByLabelText("Write a post");
	fireEvent.change(field, { target: { value: "Draft" } });
	fireEvent.click(screen.getByLabelText("Post to channel"));
	fireEvent.click(await screen.findByRole("menuitem", { name: /Design$/ }));

	for (const label of ["Expand composer", "Restore size"]) {
		fireEvent.click(screen.getByRole("button", { name: label }));
		expect(screen.getByLabelText("Write a post")).toBe(field);
		expect(field).toHaveProperty("value", "Draft");
		expect(screen.getByLabelText("Post to channel").textContent).toContain(
			"Design",
		);
	}
	expect(screen.getByRole("button", { name: "Expand composer" })).toBeTruthy();
	expect(publish).not.toHaveBeenCalled();
});

test("Feed lets the author choose the post destination before submitting", async () => {
	vi.mocked(publish).mockResolvedValue(postId.parse(7));
	const onPosted = compose(null);
	const destination = await screen.findByLabelText("Post to channel");
	expect(destination.textContent).toContain("General");
	fireEvent.click(destination);
	fireEvent.click(
		await screen.findByRole("menuitem", {
			name: /^Restricted channel\s*Design$/,
		}),
	);
	const submit = screen.getByRole("button", { name: "Post" });
	expect(submit.hasAttribute("disabled")).toBe(true);
	fireEvent.change(screen.getByLabelText("Write a post"), {
		target: { value: "Launch update" },
	});
	fireEvent.click(submit);
	await waitFor(() => expect(onPosted).toHaveBeenCalledOnce());
	expect(publish).toHaveBeenCalledWith({
		data: {
			organizationId: workspace.id,
			body: "Launch update",
			target: { kind: "channel", channelId: design.id },
		},
	});
});

test("channel posts stay in that channel and keep their draft if posting fails", async () => {
	vi.mocked(publish).mockRejectedValue(new Error("Offline"));
	const onPosted = compose(design);
	const field = await screen.findByLabelText("Write a post");
	expect(screen.queryByLabelText("Post to channel")).toBeNull();
	fireEvent.change(field, { target: { value: "Draft" } });
	fireEvent.keyDown(field, { key: "Enter", metaKey: true });
	expect(
		(await screen.findByText(/Could not send/)).closest('[data-type="error"]'),
	).toBeTruthy();
	expect(field).toHaveProperty("value", "Draft");
	expect(onPosted).not.toHaveBeenCalled();
	expect(publish).toHaveBeenCalledWith({
		data: {
			organizationId: workspace.id,
			body: "Draft",
			target: { kind: "channel", channelId: design.id },
		},
	});
});

function comment() {
	const root: Post = {
		id: postId.parse(1),
		channelId: general.id,
		body: "Root",
		parentId: null,
		attachments: [],
		mentions: [],
		authorName: "Jo",
		canDelete: false,
		createdAt: new Date(),
		reactions: [],
	};
	const onSent = vi.fn();
	render(
		<QueryClientProvider client={new QueryClient()}>
			<CommentComposer
				workspace={workspace}
				root={root}
				parent={root}
				field={{ current: null }}
				cancel={vi.fn()}
				onSent={onSent}
			/>
			<Toaster theme="light" />
		</QueryClientProvider>,
	);
	return {
		onSent,
		field: screen.getByLabelText("Write a comment"),
		send: screen.getByLabelText("Send comment"),
	};
}

test("a file-only comment can be retried without losing pasted files", async () => {
	vi.mocked(publishWithFiles)
		.mockRejectedValueOnce(new Error("Offline"))
		.mockResolvedValue(postId.parse(2));
	const { onSent, field, send } = comment();
	expect(send.hasAttribute("disabled")).toBe(true);
	const photo = new File(["bytes"], "photo.png", { type: "image/png" });
	fireEvent.paste(field, { clipboardData: { files: [photo] } });
	fireEvent.drop(field, {
		dataTransfer: { files: [new File(["draft"], "notes.md")] },
	});
	fireEvent.click(screen.getByLabelText("Remove notes.md"));
	fireEvent.click(send);
	expect(
		(await screen.findByText(/Could not send/)).closest('[data-type="error"]'),
	).toBeTruthy();
	expect(screen.getByLabelText("Remove photo.png")).toBeTruthy();
	fireEvent.click(send);
	await waitFor(() => expect(onSent).toHaveBeenCalledWith(2));
	const form = vi.mocked(publishWithFiles).mock.calls[1]?.[0].data;
	expect.assert(form);
	expect(form.getAll("file")).toEqual([photo]);
	expect(JSON.parse(String(form.get("message")))).toMatchObject({
		target: { kind: "reply", parentId: 1 },
		body: "",
	});
	expect(screen.queryByLabelText("Remove photo.png")).toBeNull();
});

test("long comments support mentions without an expand button", async () => {
	const person = { memberId: "m1", name: "Jo Brown" };
	vi.mocked(findPeople).mockResolvedValue([person]);
	vi.mocked(publish).mockResolvedValue(postId.parse(2));
	const { field, onSent } = comment();
	const body = "Launch plan\n".repeat(900);
	fireEvent.change(field, { target: { value: body } });
	expect(screen.queryByLabelText("Expand composer")).toBeNull();
	expect(field).toHaveProperty("value", body);
	fireEvent.change(field, { target: { value: `${body}@Jo` } });
	await screen.findByRole("option", { name: "Jo Brown" });
	fireEvent.keyDown(field, { key: "Enter" });
	expect(field).toHaveProperty("value", `${body}@Jo Brown `);
	fireEvent.keyDown(field, { key: "Enter", ctrlKey: true });
	await waitFor(() => expect(onSent).toHaveBeenCalledWith(2));
	expect(publish).toHaveBeenCalledWith({
		data: {
			organizationId: workspace.id,
			target: { kind: "reply", parentId: 1 },
			body: `${body}@Jo Brown `,
			mentions: [person],
		},
	});
});

test("rejects excess attachments and oversized pastes without changing the draft", async () => {
	const { field } = comment();
	fireEvent.change(field, { target: { value: "Keep this text" } });
	fireEvent.paste(field, {
		clipboardData: { files: [], getData: () => "a".repeat(20_000) },
	});
	expect(
		(await screen.findByText(/20,000/)).closest('[data-type="error"]'),
	).toBeTruthy();
	const file = new File(["bytes"], "keep.txt");
	fireEvent.change(screen.getByLabelText("Choose files"), {
		target: { files: [file] },
	});
	fireEvent.drop(field, { dataTransfer: { files: Array(5).fill(file) } });
	expect(
		(await screen.findByText(/5 files/)).closest('[data-type="error"]'),
	).toBeTruthy();
	expect(field).toHaveProperty("value", "Keep this text");
	expect(screen.getAllByLabelText("Remove keep.txt")).toHaveLength(1);
	expect(publishWithFiles).not.toHaveBeenCalled();
});
