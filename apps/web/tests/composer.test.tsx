// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { channelId, workspaceId } from "@townsqr/contract/model";
import type { Post } from "@townsqr/contract/posts";
import type { Channel, Workspace } from "@townsqr/contract/workspace";
import { Toaster } from "sonner";
import { afterEach, expect, test, vi } from "vitest";
import { CommentComposer } from "#/features/composer/comment-composer.tsx";
import { NewPostDialog } from "#/features/composer/new-post-dialog.tsx";
import { api } from "#/lib/api.ts";
import {
	append,
	draftOf,
	selectText,
	stubEditorLayout,
	typeInto,
} from "./editor.ts";
import { testPostId } from "./ids.ts";

vi.mock("#/lib/api.ts", async () => (await import("./api-mock.ts")).apiModule);
const publish = vi.mocked(api.posts.create);
const findPeople = vi.mocked(api.posts.mentionCandidates);

const design = {
	id: channelId.parse("d"),
	name: "Design",
	slug: "design",
	restricted: true,
	icon: null,
};
const general = {
	id: channelId.parse("g"),
	name: "General",
	slug: "general",
	restricted: false,
	icon: null,
};
const workspace: Workspace = {
	id: workspaceId.parse("studio"),
	slug: "studio",
	name: "Studio",
	user: {
		id: "user",
		memberId: "member-user",
		name: "Jo",
		email: "jo@example.com",
		presence: { away: false, status: null },
	},
	role: "member",
	canManageWorkspace: false,
	inviteCode: null,
	channels: [design, general],
};

stubEditorLayout();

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
	typeInto(field, "Draft");
	fireEvent.click(screen.getByLabelText("Post to channel"));
	fireEvent.click(await screen.findByRole("menuitem", { name: /Design$/ }));

	for (const label of ["Expand composer", "Restore size"]) {
		fireEvent.click(screen.getByRole("button", { name: label }));
		expect(screen.getByLabelText("Write a post")).toBe(field);
		expect(draftOf(field)).toBe("Draft");
		expect(screen.getByLabelText("Post to channel").textContent).toContain(
			"Design",
		);
	}
	expect(screen.getByRole("button", { name: "Expand composer" })).toBeTruthy();
	expect(publish).not.toHaveBeenCalled();
});

test("Feed lets the author choose the post destination before submitting", async () => {
	publish.mockResolvedValue(testPostId(7));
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
	typeInto(screen.getByLabelText("Write a post"), "Launch update");
	fireEvent.click(submit);
	await waitFor(() => expect(onPosted).toHaveBeenCalledOnce());
	expect(publish).toHaveBeenCalledWith({
		organizationId: workspace.id,
		body: "Launch update",
		target: { kind: "channel", channelId: design.id },
	});
});

test("channel posts stay in that channel and keep their draft if posting fails", async () => {
	publish.mockRejectedValue(new Error("Offline"));
	const onPosted = compose(design);
	const field = await screen.findByLabelText("Write a post");
	expect(screen.queryByLabelText("Post to channel")).toBeNull();
	typeInto(field, "Draft");
	fireEvent.keyDown(field, { key: "Enter", metaKey: true });
	expect(
		(await screen.findByText(/Could not send/)).closest('[data-type="error"]'),
	).toBeTruthy();
	expect(draftOf(field)).toBe("Draft");
	expect(onPosted).not.toHaveBeenCalled();
	expect(publish).toHaveBeenCalledWith({
		organizationId: workspace.id,
		body: "Draft",
		target: { kind: "channel", channelId: design.id },
	});
});

function comment() {
	const root: Post = {
		id: testPostId(1),
		channelId: general.id,
		body: "Root",
		parentId: null,
		attachments: [],
		mentions: [],
		authorName: "Jo",
		isAuthor: false,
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
	publish
		.mockRejectedValueOnce(new Error("Offline"))
		.mockResolvedValue(testPostId(2));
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
	await waitFor(() => expect(onSent).toHaveBeenCalledWith(testPostId(2)));
	expect(publish.mock.calls[1]?.[0]).toMatchObject({
		target: { kind: "reply", parentId: testPostId(1) },
		body: "",
		files: [photo],
	});
	expect(screen.queryByLabelText("Remove photo.png")).toBeNull();
});

test("long comments support mentions without an expand button", async () => {
	const person = { memberId: "m1", name: "Jo Brown" };
	findPeople.mockResolvedValue([person]);
	publish.mockResolvedValue(testPostId(2));
	const { field, onSent } = comment();
	const body = "Launch plan\n".repeat(900);
	typeInto(field, body);
	expect(screen.queryByLabelText("Expand composer")).toBeNull();
	expect(draftOf(field)).toBe(body);
	append(field, "@Jo");
	await screen.findByRole("option", { name: "Jo Brown" });
	fireEvent.keyDown(field, { key: "Enter" });
	expect(draftOf(field)).toBe(`${body}@Jo Brown `);
	fireEvent.keyDown(field, { key: "Enter", ctrlKey: true });
	await waitFor(() => expect(onSent).toHaveBeenCalledWith(testPostId(2)));
	expect(publish).toHaveBeenCalledWith({
		organizationId: workspace.id,
		target: { kind: "reply", parentId: testPostId(1) },
		body: `${body}@Jo Brown `,
		mentions: [person],
	});
});

test("rejects excess attachments and oversized pastes without changing the draft", async () => {
	const { field } = comment();
	typeInto(field, "Keep this text");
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
	expect(draftOf(field)).toBe("Keep this text");
	expect(screen.getAllByLabelText("Remove keep.txt")).toHaveLength(1);
	expect(publish).not.toHaveBeenCalled();
});

test("highlighting text floats the formatting bar, which only accepts real links", async () => {
	compose(design);
	const field = await screen.findByLabelText("Write a post");
	typeInto(field, "Read the plan today");
	const bar = () => screen.queryByRole("dialog", { name: "Formatting" });
	expect(bar()).toBeNull();
	selectText(field, "the plan");
	await waitFor(() => expect(bar()).toBeTruthy());
	const keepsFocus = !fireEvent.mouseDown(
		screen.getByRole("button", { name: "Bold" }),
	);
	expect(keepsFocus).toBe(true);
	fireEvent.click(screen.getByRole("button", { name: "Bold" }));
	expect(draftOf(field)).toBe("Read **the plan** today");
	expect(
		screen.getByRole("button", { name: "Bold" }).getAttribute("aria-pressed"),
	).toBe("true");
	fireEvent.click(screen.getByRole("button", { name: "Heading 2" }));
	expect(draftOf(field)).toBe("## Read **the plan** today");

	fireEvent.click(screen.getByRole("button", { name: "Link" }));
	const address = await screen.findByLabelText("Link address");
	fireEvent.change(address, { target: { value: "javascript:alert(1)" } });
	fireEvent.keyDown(address, { key: "Enter" });
	expect(address.getAttribute("aria-invalid")).toBe("true");
	fireEvent.change(address, { target: { value: "example.com/plan" } });
	fireEvent.keyDown(address, { key: "Enter" });
	expect(draftOf(field)).toBe(
		"## Read [**the plan**](https://example.com/plan) today",
	);
	expect(publish).not.toHaveBeenCalled();

	await waitFor(() => expect(bar()).toBeTruthy());
	fireEvent.keyDown(field, { key: "Escape" });
	await waitFor(() => expect(bar()).toBeNull());
	expect(screen.getByLabelText("Write a post")).toBe(field);
});

test("typing a slash inserts blocks, and a path is left alone", async () => {
	const { field, onSent } = comment();
	publish.mockResolvedValue(testPostId(2));
	append(field, "/");
	expect(
		(await screen.findAllByRole("option")).map((item) => item.textContent),
	).toEqual([
		"Text",
		"Heading 1#",
		"Heading 2##",
		"Heading 3###",
		"Bulleted list-",
		"Numbered list1.",
		"Quote>",
		"Code block```",
		"Divider---",
		"Mention someone@",
		"Attach files",
	]);
	append(field, "num");
	await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(1));
	fireEvent.keyDown(field, { key: "Enter" });
	append(field, "First");
	expect(draftOf(field)).toBe("1. First");
	expect(screen.queryByRole("listbox")).toBeNull();

	append(field, " /usr");
	expect(screen.queryByRole("listbox")).toBeNull();
	fireEvent.keyDown(field, { key: "Enter", metaKey: true });
	await waitFor(() => expect(onSent).toHaveBeenCalledOnce());
	expect(publish.mock.calls[0]?.[0].body).toBe("1. First /usr");
});

test("the add button opens the block menu and its headings work inside lists", async () => {
	const { field } = comment();
	typeInto(field, "- One");
	append(field, " ");
	fireEvent.click(screen.getByRole("button", { name: "Add a block" }));
	fireEvent.click(await screen.findByRole("option", { name: /Heading 1/ }));
	expect(draftOf(field).trim()).toBe("# One");
});

test("pasted Markdown becomes formatted text and sending clears the editor", async () => {
	publish.mockResolvedValue(testPostId(2));
	const { field, send, onSent } = comment();
	fireEvent.paste(field, {
		clipboardData: {
			files: [],
			types: ["text/plain"],
			getData: (type: string) =>
				type === "text/plain" ? "Plan\n\n- **One**\n- Two" : "",
		},
	});
	expect(field.querySelectorAll("li")).toHaveLength(2);
	expect(draftOf(field)).toBe("Plan\n\n- **One**\n- Two");
	fireEvent.click(send);
	await waitFor(() => expect(onSent).toHaveBeenCalledOnce());
	await waitFor(() => expect(draftOf(field)).toBe(""));
	expect(field.querySelector("li")).toBeNull();
});
