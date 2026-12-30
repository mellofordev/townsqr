import { createStore, useStore } from "@tanstack/react-store";
import { toast } from "sonner";

const themeKey = "townsqr-theme";

// index.html applies the saved theme before the first paint.
const darkMode = createStore(
	document.documentElement.classList.contains("dark"),
);

function show(dark: boolean) {
	document.documentElement.classList.toggle("dark", dark);
	document
		.querySelector('meta[name="theme-color"]')
		?.setAttribute("content", dark ? "#0a0a0a" : "#f8f8f7");
	darkMode.setState(() => dark);
}

window.addEventListener("storage", ({ key, newValue }) => {
	if (key === themeKey || key === null) show(newValue === "dark");
});

export function applyDark(dark: boolean) {
	show(dark);
	try {
		localStorage.setItem(themeKey, dark ? "dark" : "light");
		return true;
	} catch {
		toast.info("Theme changed for this tab only.", { id: "theme" });
		return false;
	}
}

export function setDark(dark: boolean) {
	if (!applyDark(dark)) return;
	toast.success(dark ? "Dark mode enabled." : "Light mode enabled.", {
		id: "theme",
	});
}

export function useDarkMode() {
	return useStore(darkMode, (dark) => dark);
}
