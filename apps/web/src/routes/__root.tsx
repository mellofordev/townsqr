import { IconContext } from "@phosphor-icons/react";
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
import { UiProvider, useDarkMode } from "#/store/ui.tsx";

interface RouterContext {
	queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterContext>()({
	head: () => ({ meta: [{ title: "TownSqr" }] }),
	component: RootLayout,
});

function RootLayout() {
	return (
		<UiProvider>
			<HeadContent />
			<App />
		</UiProvider>
	);
}

function App() {
	useKeyboardInput();
	const { dark } = useDarkMode();
	return (
		<IconContext
			value={{ "aria-hidden": true, size: "1em", style: { scale: 1.1 } }}
		>
			<TooltipProvider>
				<Outlet />
				<RouteProgress />
				<Toaster theme={dark ? "dark" : "light"} className="ui-toaster" />
			</TooltipProvider>
		</IconContext>
	);
}
