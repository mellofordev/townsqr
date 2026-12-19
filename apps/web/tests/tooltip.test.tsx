// @vitest-environment jsdom
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "#/components/ui/tooltip.tsx";

afterEach(() => {
	cleanup();
	vi.useRealTimers();
});

function hover(button: HTMLElement) {
	fireEvent.mouseEnter(button);
	fireEvent.mouseMove(button);
}

async function advance(ms: number) {
	await act(() => vi.advanceTimersByTimeAsync(ms));
}

test("quick passes stay quiet and adjacent tooltips share the initial hover delay", async () => {
	vi.useFakeTimers();
	render(
		<TooltipProvider>
			{["Home", "Chat"].map((label) => (
				<Tooltip key={label}>
					<TooltipTrigger aria-label={label} />
					<TooltipContent>{label}</TooltipContent>
				</Tooltip>
			))}
		</TooltipProvider>,
	);
	const home = screen.getByRole("button", { name: "Home" });
	const chat = screen.getByRole("button", { name: "Chat" });

	hover(home);
	await advance(100);
	fireEvent.mouseLeave(home);
	await advance(500);
	expect(screen.queryByText("Home")).toBeNull();

	hover(home);
	await advance(499);
	expect(screen.queryByText("Home")).toBeNull();
	await advance(1);
	expect(screen.getByText("Home")).toBeTruthy();

	fireEvent.mouseLeave(home, { relatedTarget: chat });
	hover(chat);
	await advance(1);
	expect(screen.getByText("Chat")).toBeTruthy();

	fireEvent.mouseLeave(chat);
	await advance(500);
	hover(home);
	await advance(499);
	expect(screen.queryByText("Home")).toBeNull();
	await advance(1);
	expect(screen.getByText("Home")).toBeTruthy();
});
