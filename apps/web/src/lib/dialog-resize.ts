// Keep the larger layout while resizing so the draft never scales with the frame.
export function prepareResize(dialog: HTMLDivElement, expanded: boolean) {
	dialog.removeAttribute("data-expanded");
	const small = dialog.getBoundingClientRect();
	dialog.setAttribute("data-expanded", "");
	const large = dialog.getBoundingClientRect();
	dialog.toggleAttribute("data-expanded", expanded);
	if (!small.width || !large.height) return;

	const dx = small.left - large.left;
	const top = small.top - large.top;
	const bottom = small.bottom - large.bottom;
	dialog
		.querySelector<HTMLElement>(".ui-composer-frame")
		?.style.setProperty(
			"--compact-frame",
			`translateY(${top}px) scale(${small.width / large.width}, ${small.height / large.height})`,
		);
	for (const part of dialog.querySelectorAll<HTMLElement>(
		"[data-corner], [role=alert]",
	)) {
		const corner = part.dataset.corner ?? "bottom-left";
		const x = corner.endsWith("right") ? -dx : dx;
		const y = corner.startsWith("top") ? top : bottom;
		part.style.setProperty("--compact-offset", `${x}px ${y}px`);
		if (part instanceof HTMLTextAreaElement) {
			part.style.setProperty(
				"--compact-clip",
				`inset(0 ${large.width - small.width}px ${large.height - small.height}px 0)`,
			);
		}
	}

	// Establish the starting positions before enabling transitions.
	dialog.dataset.resizing = "start";
	dialog.getBoundingClientRect();
	dialog.dataset.resizing = "active";
}
