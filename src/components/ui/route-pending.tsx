import { useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";

export function RouteProgress() {
	const loading = useRouterState({ select: (state) => state.isLoading });
	const [visible, setVisible] = useState(false);
	useEffect(() => {
		if (!loading) return;
		const timer = window.setTimeout(() => setVisible(true), 200);
		return () => {
			window.clearTimeout(timer);
			setVisible(false);
		};
	}, [loading]);
	if (!loading || !visible) return null;
	return (
		<output
			aria-label="Loading page"
			className="pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5 bg-foreground/50 motion-safe:animate-pulse"
		>
			<span className="sr-only">Loading page…</span>
		</output>
	);
}

export function RoutePending() {
	return (
		<div className="flex h-svh w-full items-center justify-center bg-background text-foreground">
			<output
				aria-label="Loading"
				className="text-sm text-muted-foreground motion-safe:size-5 motion-safe:animate-spin motion-safe:[animation-duration:700ms] motion-safe:rounded-full motion-safe:border motion-safe:border-muted-foreground/25 motion-safe:border-t-foreground"
			>
				<span className="motion-safe:sr-only">Loading…</span>
			</output>
		</div>
	);
}
