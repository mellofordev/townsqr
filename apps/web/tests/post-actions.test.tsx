// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { channelId, workspaceId } from "@townsqr/contract/model";
import type { Conversation } from "@townsqr/contract/posts";
import type { Workspace } from "@townsqr/contract/workspace";
import { Toaster } from "sonner";
import { afterEach, expect, test, vi } from "vitest";
import { PostMenus } from "#/features/feed/post-menus.tsx";
import { PostDetail } from "#/features/feed/thread.tsx";
import { api } from "#/lib/api.ts";
import { WorkspaceContext } from "#/store/workspace.ts";
import { draftOf, selectText, stubEditorLayout, typeInto } from "./editor.ts";
import { testPostId } from "./ids.ts";

vi.mock("#/lib/api.ts", async () => (await import("./api-mock.ts")).apiModule);
const edit = vi.mocked(api.posts.edit);
const remove = vi.mocked(api.posts.remove);

const workspace: Workspace = {
	id: workspaceId.parse("studio"),
	slug: "studio",
	name: "Studio",
	role: "member",
	canManageWorkspace: false,
	inviteCode: null,
	user: {
		id: "user",
		memberId: "member-user",
		name: "Jo",
		email: "jo@example.com",
		presence: { away: false, status: null },
	},
	channels: [],
};

const message = (n: number, patch: Partial<Conversation>): Conversation => ({
	id: testPostId(n),
	channelId: channelId.parse("g"),
	parentId: null,
	body: "Launch on tuesday",
	attachments: [],
	mentions: [],
	isAuthor: true,
	canDelete: true,
	authorName: "Jo",
	createdAt: new Date(),
	reactions: [],
	replies: [],
	commentCount: 0,
	...patch,
});

stubEditorLayout();
afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

function show(entry: Conversation, viewer = workspace) {
	const onDeleted = vi.fn();
	render(
		<QueryClientProvider client={new QueryClient()}>
			<WorkspaceContext value={viewer}>
				<PostDetail
					entry={entry}
					thread={{
						workspace: viewer,
						onReply: vi.fn(),
						composer: () => null,
						onDeleted,
					}}
				/>
				<PostMenus />
				<Toaster theme="light" />
			</WorkspaceContext>
		</QueryClientProvider>,
	);
	return onDeleted;
}

async function choose(name: string) {
	fireEvent.click(screen.getByRole("button", { name: "Post actions" }));
	fireEvent.click(await screen.findByRole("menuitem", { name }));
}

test("an author edits a post in the full composer and a failed save keeps the changes", async () => {
	edit.mockRejectedValueOnce(new Error("Offline")).mockResolvedValue(undefined);
	show(message(1, {}));
	await choose("Edit post");
	const field = await screen.findByLabelText("Edit your post");
	await waitFor(() => expect(document.activeElement).toBe(field));
	expect(draftOf(field)).toBe("Launch on tuesday");
	expect(screen.getByRole("dialog").textContent).toContain("Edit post");
	expect(screen.queryByRole("button", { name: "Attach files" })).toBeNull();
	const save = screen.getByRole("button", { name: "Save" });
	expect(save.hasAttribute("disabled")).toBe(true);
	typeInto(field, "Launch on friday");
	fireEvent.keyDown(field, { key: "Escape" });
	expect(screen.getByLabelText("Edit your post")).toBe(field);
	fireEvent.click(save);
	await screen.findByText(/Could not save/);
	expect(draftOf(field)).toBe("Launch on friday");
	fireEvent.click(screen.getByRole("button", { name: "Save" }));
	await waitFor(() =>
		expect(screen.queryByLabelText("Edit your post")).toBeNull(),
	);
	expect(edit).toHaveBeenLastCalledWith({
		organizationId: workspace.id,
		postId: testPostId(1),
		body: "Launch on friday",
		mentions: [],
	});
});

test("deleting a post warns that its comments go with it", async () => {
	remove.mockResolvedValue(undefined);
	const reply = message(2, {
		parentId: testPostId(1),
		isAuthor: false,
		canDelete: false,
	});
	const onDeleted = show(message(1, { replies: [reply], commentCount: 1 }));
	await choose("Delete post");
	const dialog = await screen.findByRole("dialog");
	expect(dialog.textContent).toContain("your post and its comment");
	expect(dialog.textContent).not.toContain("You didn’t write");
	fireEvent.click(within(dialog).getByRole("button", { name: "Delete post" }));
	await waitFor(() => expect(onDeleted).toHaveBeenCalledOnce());
	expect(remove).toHaveBeenCalledWith({
		organizationId: workspace.id,
		postId: testPostId(1),
	});
});

test("an admin is warned before deleting someone else's post and cannot edit it", async () => {
	remove.mockResolvedValue(undefined);
	show(message(1, { isAuthor: false, authorName: "Em" }), {
		...workspace,
		role: "admin",
		canManageWorkspace: true,
	});
	fireEvent.click(screen.getByRole("button", { name: "Post actions" }));
	const item = await screen.findByRole("menuitem", { name: "Delete post" });
	expect(screen.queryByRole("menuitem", { name: "Edit post" })).toBeNull();
	fireEvent.click(item);
	const dialog = await screen.findByRole("dialog");
	expect(dialog.textContent).toContain("You didn’t write this post");
	expect(dialog.textContent).toContain("posted by Em");
	expect(dialog.textContent).toContain("as a workspace admin");
	expect(remove).not.toHaveBeenCalled();
	fireEvent.click(within(dialog).getByRole("button", { name: "Delete post" }));
	await waitFor(() => expect(remove).toHaveBeenCalledOnce());
});

test("an ended Town can be deleted but not edited", async () => {
	show(message(1, { town: { status: "ended" } }));
	fireEvent.click(screen.getByRole("button", { name: "Post actions" }));
	await screen.findByRole("menuitem", { name: "Delete post" });
	expect(screen.queryByRole("menuitem", { name: "Edit post" })).toBeNull();
});

test("a comment is edited in place with the same editor and formatting", async () => {
	edit.mockResolvedValue(undefined);
	const reply = message(2, {
		parentId: testPostId(1),
		body: "- **One**\n- Two",
	});
	show(message(1, { replies: [reply], commentCount: 1 }));
	expect(screen.getAllByRole("listitem")).toHaveLength(2);
	fireEvent.click(screen.getByRole("button", { name: "Comment actions" }));
	fireEvent.click(
		await screen.findByRole("menuitem", { name: "Edit comment" }),
	);
	const field = await screen.findByLabelText("Edit your comment");
	expect(within(field).getAllByRole("listitem")).toHaveLength(2);
	expect(screen.queryByRole("dialog")).toBeNull();
	selectText(field, "Two");
	fireEvent.click(await screen.findByRole("button", { name: "Italic" }));
	fireEvent.click(screen.getByRole("button", { name: "Save" }));
	await waitFor(() => expect(edit).toHaveBeenCalledOnce());
	expect(edit.mock.calls[0]?.[0].body).toBe("- **One**\n- _Two_");
});

test("hovering a reaction lists who reacted", async () => {
	vi.mocked(api.posts.reactors).mockResolvedValue([
		{ memberId: "member-user", name: "Jo" },
		{ memberId: "member-bea", name: "Bea" },
	]);
	show(message(1, { reactions: [{ emoji: "🎉", count: 3, mine: true }] }));
	expect(api.posts.reactors).not.toHaveBeenCalled();
	const reaction = screen.getByRole("button", { name: /3$/ });
	fireEvent.mouseEnter(reaction);
	fireEvent.mouseMove(reaction);
	expect(await screen.findByText("Bea")).toBeTruthy();
	expect(screen.getByText("You")).toBeTruthy();
	expect(screen.getByText("and 1 more")).toBeTruthy();
	expect(api.posts.reactors).toHaveBeenCalledWith({
		organizationId: workspace.id,
		postId: testPostId(1),
		emoji: "🎉",
	});
});

test("the shared popups act on the comment that opened them", async () => {
	remove.mockResolvedValue(undefined);
	const replies = [2, 3].map((id) =>
		message(id, { parentId: testPostId(1), body: `Comment ${id}` }),
	);
	show(message(1, { replies, commentCount: 2 }));
	const [first, second] = screen.getAllByRole("button", {
		name: "Comment actions",
	});
	expect.assert(first && second);
	fireEvent.click(first);
	fireEvent.keyDown(await screen.findByRole("menu"), { key: "Escape" });
	await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
	fireEvent.click(second);
	fireEvent.click(
		await screen.findByRole("menuitem", { name: "Delete comment" }),
	);
	const dialog = await screen.findByRole("dialog");
	expect(dialog.textContent).toContain("Comment 3");
	fireEvent.click(
		within(dialog).getByRole("button", { name: "Delete comment" }),
	);
	await waitFor(() =>
		expect(remove).toHaveBeenCalledWith({
			organizationId: workspace.id,
			postId: testPostId(3),
		}),
	);
	await waitFor(() => expect(document.activeElement).toBe(second));
});
