import { QueryClient } from "@tanstack/react-query";
import { expect, test } from "vitest";
import { invalidatePosts, workspaceKeys } from "#/store/query-keys.ts";
import { channelId, workspaceId } from "#/types/model.ts";

test("a post mutation refreshes the feed, search and files for just one account and workspace", async () => {
	const client = new QueryClient();
	const studio = workspaceId.parse("studio");
	const keys = workspaceKeys("alex", studio);
	const affected = [
		[...keys.feed, channelId.parse("general")],
		[...keys.knowledge, { term: "budget" }],
		[...keys.knowledge, { filesOnly: true }],
	];
	const unrelated = [
		keys.mentions,
		keys.access,
		workspaceKeys("alex", workspaceId.parse("other")).feed,
		workspaceKeys("sam", studio).knowledge,
	];
	for (const key of [...affected, ...unrelated]) client.setQueryData(key, []);
	await invalidatePosts(client, "alex", studio);
	for (const key of affected)
		expect(client.getQueryState(key)?.isInvalidated).toBe(true);
	for (const key of unrelated)
		expect(client.getQueryState(key)?.isInvalidated).toBe(false);
	client.clear();
});
