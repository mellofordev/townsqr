import type { Api } from "@townsqr/client/api";
import * as data from "../data";

const answers = {
	session: { get: async () => data.workspace.user },
	workspaces: {
		get: async () => data.workspace,
		list: async () => ({
			items: [data.workspace],
			defaultSlug: data.workspace.slug,
		}),
	},
	posts: {
		feed: async () => ({ posts: data.posts, before: null }),
	},
	notifications: {
		list: async () => ({ items: data.notifications, before: null, unread: 3 }),
		preferences: async () => [],
	},
	emoji: { list: async () => [] },
	ontology: {
		search: async () => ({ nodes: [], before: null, semantic: true }),
		node: async () => data.connections,
	},
};

export const api = answers as unknown as Api;
export const connectRealtime = async () => "";
