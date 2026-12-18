import { IconContext } from "@phosphor-icons/react";
import type { QueryClient } from "@tanstack/react-query";
import {
	createRootRouteWithContext,
	HeadContent,
	Outlet,
	Scripts,
} from "@tanstack/react-router";
import { TooltipProvider } from "#/components/ui/tooltip.tsx";
import { useKeyboardInput } from "#/hooks/use-keyboard-input.ts";
import appCss from "../styles.css?url";

interface MyRouterContext {
	queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<MyRouterContext>()({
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
				<Outlet />
			</TooltipProvider>
		</IconContext>
	);
}

function RootDocument({ children }: { children: React.ReactNode }) {
	return (
		<html lang="en" suppressHydrationWarning>
			<head>
				<script>{`try { if (localStorage.getItem("townsqr-theme") === "dark") document.documentElement.classList.add("dark") } catch {}`}</script>
				<HeadContent />
			</head>
			<body>
				{children}
				<Scripts />
			</body>
		</html>
	);
}
