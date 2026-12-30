import type { QueryClient } from "@tanstack/react-query";
import {
	createRootRouteWithContext,
	HeadContent,
	Outlet,
} from "@tanstack/react-router";
import { Toaster } from "sonner";
import { RouteProgress } from "#/components/ui/route-pending.tsx";
import { TooltipProvider } from "#/components/ui/tooltip.tsx";
import { useKeyboardInput } from "#/hooks/use-keyboard-input.ts";
import { useDarkMode } from "#/store/theme.ts";

interface RouterContext {
	queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterContext>()({
	head: () => ({ meta: [{ title: "Townsqr" }] }),
	component: RootLayout,
});

function RootLayout() {
	useKeyboardInput();
	const dark = useDarkMode();
	return (
		<TooltipProvider>
			<HeadContent />
			<div className="ui-titlebar" />
			<Outlet />
			<RouteProgress />
			<Toaster theme={dark ? "dark" : "light"} className="ui-toaster" />
		</TooltipProvider>
	);
}
