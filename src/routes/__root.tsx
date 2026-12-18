import { IconContext } from "@phosphor-icons/react";
import type { QueryClient } from "@tanstack/react-query";
import {
	createRootRouteWithContext,
	HeadContent,
	Outlet,
	Scripts,
} from "@tanstack/react-router";
import { Toaster } from "#/components/ui/sonner.tsx";
import { TooltipProvider } from "#/components/ui/tooltip.tsx";
import { useKeyboardInput } from "#/hooks/use-keyboard-input.ts";
import { themeScript, UiProvider, useDarkMode } from "#/store/ui.tsx";

import appCss from "../styles.css?url";

interface RouterContext {
	queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterContext>()({
	head: () => ({
		meta: [
			{
				charSet: "utf-8",
			},
			{
				name: "viewport",
				content:
					"width=device-width, initial-scale=1, interactive-widget=resizes-content",
			},
			{
				title: "TownSqr",
			},
		],
		links: [
			{ rel: "icon", type: "image/svg+xml", href: "/townsqr.svg" },
			{
				rel: "stylesheet",
				href: appCss,
			},
		],
	}),
	component: RootLayout,
	shellComponent: RootDocument,
});

function RootLayout() {
	useKeyboardInput();
	return (
		<IconContext value={{ "aria-hidden": true, size: "1em" }}>
			<TooltipProvider>
				<UiProvider>
					<Outlet />
					<AppToaster />
				</UiProvider>
			</TooltipProvider>
		</IconContext>
	);
}

function AppToaster() {
	const { dark } = useDarkMode();
	return (
		<Toaster
			theme={dark ? "dark" : "light"}
			position="bottom-center"
			closeButton
			duration={3500}
			mobileOffset={{ bottom: "max(16px, env(safe-area-inset-bottom))" }}
		/>
	);
}

function RootDocument({ children }: { children: React.ReactNode }) {
	return (
		<html lang="en" suppressHydrationWarning>
			<head>
				<script>{themeScript}</script>
				<HeadContent />
			</head>
			<body>
				{children}
				<Scripts />
			</body>
		</html>
	);
}
