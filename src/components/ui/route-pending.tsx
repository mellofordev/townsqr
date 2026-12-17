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
