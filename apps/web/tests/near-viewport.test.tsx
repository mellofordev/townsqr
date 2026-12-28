// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NearViewport } from "#/components/near-viewport.tsx";

let report: (entry: {
	isIntersecting: boolean;
	width: number;
	height: number;
}) => void;

beforeEach(() => {
	vi.stubGlobal(
		"IntersectionObserver",
		class {
			constructor(callback: (entries: unknown[]) => void) {
				report = ({ isIntersecting, width, height }) =>
					act(() =>
						callback([
							{ isIntersecting, boundingClientRect: { width, height } },
						]),
					);
			}
			observe() {}
			disconnect() {}
		},
	);
});
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

function show(source = {}) {
	return render(
		<NearViewport viewport={{ current: null }} source={source}>
			{() => <button type="button">Post</button>}
		</NearViewport>,
	);
}

it("unmounts far content, keeps its height and restores it nearby", () => {
	const { container } = show();
	report({ isIntersecting: false, width: 600, height: 420 });
	expect(screen.queryByText("Post")).toBeNull();
	expect((container.firstChild as HTMLElement).style.height).toBe("420px");
	report({ isIntersecting: true, width: 600, height: 420 });
	expect(screen.getByText("Post")).toBeTruthy();
	expect((container.firstChild as HTMLElement).style.height).toBe("");
});

it("keeps content while the list is hidden or has focus", () => {
	show();
	report({ isIntersecting: false, width: 0, height: 0 });
	expect(screen.getByText("Post")).toBeTruthy();
	screen.getByText("Post").focus();
	report({ isIntersecting: false, width: 600, height: 420 });
	expect(screen.getByText("Post")).toBeTruthy();
});

it("remembers the height when the list is opened again", () => {
	const source = {};
	const first = show(source);
	report({ isIntersecting: false, width: 600, height: 420 });
	first.unmount();
	const { container } = show(source);
	expect((container.firstChild as HTMLElement).style.height).toBe("420px");
	expect(screen.queryByText("Post")).toBeNull();
});
