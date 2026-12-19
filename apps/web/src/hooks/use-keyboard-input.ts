import { useEffect } from "react";

export function isKeyboardInput() {
	return (
		typeof document !== "undefined" &&
		document.documentElement.hasAttribute("data-keyboard")
	);
}

// Listen above the app shell so portalled and nested controls share the same input mode.
export function useKeyboardInput() {
	useEffect(() => {
		const root = document.documentElement;

		function onPointer() {
			root.removeAttribute("data-keyboard");
			document.removeEventListener("pointermove", onPointer, true);
		}

		function onKeyDown(event: KeyboardEvent) {
			if (event.repeat || isKeyboardInput()) return;
			root.setAttribute("data-keyboard", "");
			document.addEventListener("pointermove", onPointer, true);
		}

		document.addEventListener("keydown", onKeyDown, true);
		document.addEventListener("pointerdown", onPointer, true);
		return () => {
			document.removeEventListener("keydown", onKeyDown, true);
			document.removeEventListener("pointerdown", onPointer, true);
			onPointer();
		};
	}, []);
}
