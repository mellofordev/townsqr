import {
	createMemoryHistory,
	RouterContextProvider,
	RouterProvider,
} from "@tanstack/react-router";
import { notificationsOptions } from "@townsqr/client/notifications";
import { conversations } from "@townsqr/client/posts";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ActivityList } from "../../../web/src/features/activity/activity-list";
import { PostDetail } from "../../../web/src/features/feed/thread";
import { NeighborhoodGraph } from "../../../web/src/features/ontology/graph";
import { createAppRouter } from "../../../web/src/router";
import { WorkspaceContext } from "../../../web/src/store/workspace";
import { type Agent, agentLogos } from "../agents";
import { connections, notifications, posts, workspace } from "./data";
import { api } from "./stubs/api";

async function createRouter(url: string) {
	const router = createAppRouter();
	router.update({
		context: router.options.context,
		history: createMemoryHistory({ initialEntries: [url] }),
	});
	await router.options.context.queryClient.prefetchInfiniteQuery(
		notificationsOptions(api, workspace),
	);
	await router.load();
	return router;
}

// The markup is a picture of the app: no links to follow and no landmarks or
// headings that would mix with the page's own.
function picture(node: ReactNode, id: string) {
	return renderToStaticMarkup(node, { identifierPrefix: id })
		.replace(/="[^"]*"/g, (value) => value.replace(/⟦[^⟧]*⟧/g, ""))
		.replace(/⟦([^⟧]*)⟧/g, '<span class="with-agent">with $1</span>')
		.replace(
			/<img src="([^"#]*)#([^"]*)"([^>]*)>/g,
			(_, image, agent: Agent, rest) =>
				`<img src="${image}"${rest}><span class="by-agent"><img src="${agentLogos[agent]}" alt=""></span>`,
		)
		.replace(/<link [^>]*>|<title>.*?<\/title>/g, "")
		.replace("workspace-shell flex h-dvh", "flex h-full")
		.replace(/ (href|id|for|aria-controls|aria-labelledby)="[^"]*"/g, "")
		.replace(
			/<(\/?)(h[1-6]|main|nav|aside|section|header|footer|article)\b/g,
			"<$1div",
		);
}

export async function appPage(url: string) {
	return picture(<RouterProvider router={await createRouter(url)} />, "page");
}

export async function view(node: ReactNode, id: string) {
	const router = await createRouter(`/${workspace.slug}`);
	const { Wrap } = router.options;
	const content = <WorkspaceContext value={workspace}>{node}</WorkspaceContext>;
	return picture(
		<RouterContextProvider router={router}>
			{Wrap ? <Wrap>{content}</Wrap> : content}
		</RouterContextProvider>,
		id,
	);
}

export function thread() {
	const entry = conversations(posts)[0];
	if (!entry) throw new Error("The sample feed is empty.");
	return view(
		<PostDetail
			entry={entry}
			source={workspace.channels.find((item) => item.id === entry.channelId)}
			thread={{ workspace, onReply: () => {}, composer: () => null }}
		/>,
		"thread",
	);
}

export const activity = () =>
	view(
		<ActivityList workspace={workspace} items={notifications} />,
		"activity",
	);

export const graph = () =>
	view(
		<NeighborhoodGraph
			center={connections.node}
			edges={connections.related}
			limit={10}
		/>,
		"graph",
	);
