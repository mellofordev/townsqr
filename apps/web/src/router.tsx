import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { RoutePending } from "#/components/ui/route-pending.tsx";
import { routeTree } from "./routeTree.gen";

export function createAppRouter() {
	const queryClient = new QueryClient();
	return createRouter({
		routeTree,
		context: { queryClient },
		Wrap: ({ children }) => (
			<QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
		),
		scrollRestoration: true,
		defaultPreload: "intent",
		defaultPreloadStaleTime: 0,
		// Query owns freshness. Keep the current matches visible until the next
		// screen has both its component and its initial data, even on revisits.
		defaultStaleReloadMode: "blocking",
		defaultPendingComponent: RoutePending,
		defaultPendingMs: Infinity,
	});
}

declare module "@tanstack/react-router" {
	interface Register {
		router: ReturnType<typeof createAppRouter>;
	}
}
