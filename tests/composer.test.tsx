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
import { NewPostDialog } from "#/components/composer.tsx";
import { publish } from "#/lib/feed.ts";
import { channelId, postId, workspaceId } from "#/lib/model.ts";
import type { Channel, Workspace } from "#/lib/workspace.ts";

vi.mock("#/lib/feed.ts", () => ({ publish: vi.fn() }));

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
	canManageChannels: false,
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
	expect(await screen.findByRole("alert")).toBeTruthy();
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
