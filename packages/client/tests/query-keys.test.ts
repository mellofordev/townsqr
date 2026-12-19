import { QueryClient } from "@tanstack/react-query";
import { channelId, workspaceId } from "@townsqr/contract/model";
import { expect, test } from "vitest";
import {
	invalidatePosts,
	invalidateProfile,
	userKeys,
	workspaceKeys,
} from "../src/query-keys.ts";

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

test("profile updates refresh the active account across workspaces and leave other accounts alone", async () => {
	const client = new QueryClient();
	const studio = workspaceId.parse("studio");
	const alex = [
		userKeys("alex").account,
		workspaceKeys("alex", studio).feed,
		workspaceKeys("alex", workspaceId.parse("other")).dms,
	];
	const sam = [userKeys("sam").account, workspaceKeys("sam", studio).feed];
	for (const queryKey of [...alex, ...sam]) client.setQueryData(queryKey, []);
	await invalidateProfile(client, "alex");
	for (const queryKey of alex)
		expect(client.getQueryState(queryKey)?.isInvalidated).toBe(true);
	for (const queryKey of sam)
		expect(client.getQueryState(queryKey)?.isInvalidated).toBe(false);
	client.clear();
});
