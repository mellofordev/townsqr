// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { workspaceId } from "@townsqr/contract/model";
import type { Workspace } from "@townsqr/contract/workspace";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { CustomEmojiProvider } from "#/components/emoji.tsx";
import { PostText } from "#/components/post-text.tsx";
import { EmojiPicker } from "#/features/emoji/emoji-picker.tsx";
import "#/features/emoji/picker-tabs.tsx";
import { api } from "#/lib/api.ts";
import { WorkspaceContext } from "#/store/workspace.ts";

vi.mock("#/lib/api.ts", async () => (await import("./api-mock.ts")).apiModule);

const party = {
	id: "5b0c3f0e-9f53-4d55-8d3c-2a4f0b8c7e11",
	name: "party_parrot",
	canRemove: true,
};

const workspace: Workspace = {
	id: workspaceId.parse("w1"),
	slug: "studio",
	name: "Studio",
	role: "member" as const,
	canManageWorkspace: false,
	inviteCode: null,
	user: {
		id: "a",
		memberId: "member-a",
		name: "Alex",
		email: "a@example.com",
		presence: { away: false, status: null },
	},
	channels: [],
};

function wrap(children: ReactNode) {
	return (
		<QueryClientProvider client={new QueryClient()}>
			<WorkspaceContext value={workspace}>
				<CustomEmojiProvider>{children}</CustomEmojiProvider>
			</WorkspaceContext>
		</QueryClientProvider>
	);
}

beforeEach(() => {
	vi.mocked(api.emoji.list).mockResolvedValue([party]);
	vi.stubGlobal(
		"fetch",
		vi.fn(async () =>
			Response.json({
				categories: ["Smileys & Emotion", "Travel & Places"],
				emoji: [
					["1f600", "grinning face", "grinning face smile", 0],
					["1f680", "rocket", "rocket space launch", 1],
				],
			}),
		),
	);
});

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
	vi.unstubAllGlobals();
	localStorage.clear();
});

test("post text shows standard and workspace emoji as images and leaves unknown shortcodes as text", async () => {
	render(wrap(<PostText body="Shipped 🚀 :party_parrot: :nope: **go 🎉**" />));
	const custom = await screen.findByRole("img", { name: ":party_parrot:" });
	expect(custom.getAttribute("src")).toBe(
		`/api/emoji?workspace=w1&id=${party.id}`,
	);
	expect(screen.getByRole("img", { name: "🚀" }).getAttribute("src")).toBe(
		"/emoji/1f680.png",
	);
	expect(
		screen.getByRole("img", { name: "🎉" }).closest("strong"),
	).not.toBeNull();
	expect(screen.getByText(/:nope:/)).toBeTruthy();
});

test("the picker finds workspace emoji next to standard ones and offers uploads", async () => {
	const onPick = vi.fn();
	render(wrap(<EmojiPicker onPick={onPick} />));
	await screen.findByRole("gridcell", { name: "rocket" });
	fireEvent.change(screen.getByRole("combobox", { name: "Search emoji" }), {
		target: { value: "part" },
	});
	expect(screen.queryByRole("gridcell", { name: "rocket" })).toBeNull();
	fireEvent.click(screen.getByRole("gridcell", { name: ":party_parrot:" }));
	expect(onPick).toHaveBeenCalledWith({
		kind: "custom",
		id: party.id,
		name: "party_parrot",
	});
	fireEvent.click(screen.getByRole("tab", { name: "Custom" }));
	fireEvent.click(screen.getByRole("button", { name: "Remove" }));
	fireEvent.click(
		await screen.findByRole("menuitem", { name: ":party_parrot:" }),
	);
	await waitFor(() =>
		expect(api.emoji.remove).toHaveBeenCalledWith({
			organizationId: "w1",
			emojiId: party.id,
		}),
	);
	fireEvent.click(screen.getByRole("button", { name: "Add custom emoji" }));
	expect(screen.getByRole("form", { name: "Add custom emoji" })).toBeTruthy();
	expect(screen.getByRole("button", { name: "Add emoji" })).toHaveProperty(
		"disabled",
		true,
	);
});

test("the arrow keys and Enter pick a search result", async () => {
	const onPick = vi.fn();
	render(wrap(<EmojiPicker onPick={onPick} />));
	await screen.findByRole("gridcell", { name: "rocket" });
	const search = screen.getByRole("combobox", { name: "Search emoji" });
	search.focus();
	fireEvent.change(search, { target: { value: "rocket" } });
	fireEvent.keyDown(search, { key: "ArrowDown" });
	fireEvent.keyDown(search, { key: "Enter" });
	expect(onPick).toHaveBeenCalledExactlyOnceWith({
		kind: "emoji",
		id: "1f680",
	});
});

test("an icon keeps its colour choice and can be picked again", async () => {
	const onPick = vi.fn();
	render(
		wrap(
			<EmojiPicker
				icons
				value={{ kind: "icon", name: "academic-cap", color: "red" }}
				onPick={onPick}
			/>,
		),
	);
	fireEvent.click(await screen.findByRole("radio", { name: "Blue" }));
	expect(onPick).toHaveBeenLastCalledWith(
		{ kind: "icon", name: "academic-cap", color: "blue" },
		true,
	);
	const cap = screen.getByRole("gridcell", { name: "academic cap" });
	expect(cap.getAttribute("aria-selected")).toBe("true");
	fireEvent.click(cap);
	expect(onPick).toHaveBeenLastCalledWith({
		kind: "icon",
		name: "academic-cap",
		color: "blue",
	});
});
