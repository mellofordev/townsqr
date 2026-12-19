import { QueryClient } from "@tanstack/react-query";
import { createRouter as createTanStackRouter } from "@tanstack/react-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";
import { RoutePending } from "#/components/ui/route-pending.tsx";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
	const context = { queryClient: new QueryClient() };

	const router = createTanStackRouter({
		routeTree,
		context,
		scrollRestoration: true,
		defaultPreload: "intent",
		defaultPreloadStaleTime: 0,
		// Query owns freshness. Keep the current matches visible until the next
		// screen has both its component and its initial data, even on revisits.
		defaultStaleReloadMode: "blocking",
		defaultPendingComponent: RoutePending,
		defaultPendingMs: Infinity,
	});

	setupRouterSsrQueryIntegration({ router, queryClient: context.queryClient });

	return router;
}

declare module "@tanstack/react-router" {
	interface Register {
		router: ReturnType<typeof getRouter>;
	}
}
