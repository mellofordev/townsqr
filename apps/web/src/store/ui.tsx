import { createStore, useStore } from "@tanstack/react-store";
import {
	createContext,
	type ReactNode,
	useContext,
	useEffect,
	useState,
} from "react";
import { toast } from "sonner";

// index.html applies the saved theme before the first paint.
const themeKey = "townsqr-theme";

function createUiStore() {
	return createStore({
		dark: document.documentElement.classList.contains("dark"),
	});
}

const UiContext = createContext<ReturnType<typeof createUiStore> | null>(null);

export function UiProvider({ children }: { children: ReactNode }) {
	const [store] = useState(createUiStore);
	useEffect(() => {
		function sync(event: StorageEvent) {
			if (event.key !== themeKey && event.key !== null) return;
			const dark = event.newValue === "dark";
			document.documentElement.classList.toggle("dark", dark);
			store.setState((state) => ({ ...state, dark }));
		}
		window.addEventListener("storage", sync);
		return () => window.removeEventListener("storage", sync);
	}, [store]);
	return <UiContext value={store}>{children}</UiContext>;
}
function useUiStore() {
	const store = useContext(UiContext);
	if (!store) throw new Error("UiProvider is required");
	return store;
}

export function useDarkMode() {
	const store = useUiStore();
	const dark = useStore(store, (state) => state.dark);
	function applyDark(checked: boolean) {
		document.documentElement.classList.toggle("dark", checked);
		store.setState((state) => ({ ...state, dark: checked }));
		const theme = checked ? "dark" : "light";
		try {
			localStorage.setItem(themeKey, theme);
			return true;
		} catch {
			toast.info("Theme changed for this tab only.", { id: "theme" });
			return false;
		}
	}
	function setDark(checked: boolean) {
		if (!applyDark(checked)) return;
		toast.success(checked ? "Dark mode enabled." : "Light mode enabled.", {
			id: "theme",
		});
	}
	return { dark, setDark, applyDark };
}
