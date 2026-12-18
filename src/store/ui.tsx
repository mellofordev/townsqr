import { createStore, useStore } from "@tanstack/react-store";
import {
	createContext,
	type ReactNode,
	useContext,
	useEffect,
	useState,
} from "react";
import { toast } from "sonner";

const themeKey = "townsqr-theme";
export const themeScript = `try { if (localStorage.getItem("${themeKey}") === "dark") document.documentElement.classList.add("dark") } catch {}`;

function createUiStore() {
	return createStore({ dark: false, sidebarCollapsed: false });
}

const UiContext = createContext<ReturnType<typeof createUiStore> | null>(null);

// Each render tree owns its store. Server requests never share user preferences.
export function UiProvider({ children }: { children: ReactNode }) {
	const [store] = useState(createUiStore);
	useEffect(() => {
		const dark = document.documentElement.classList.contains("dark");
		store.setState((state) => ({ ...state, dark }));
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
export function useSidebar() {
	const store = useUiStore();
	const collapsed = useStore(store, (state) => state.sidebarCollapsed);
	function toggleSidebar() {
		store.setState((state) => ({
			...state,
			sidebarCollapsed: !state.sidebarCollapsed,
		}));
	}
	return { collapsed, toggleSidebar };
}
export function useDarkMode() {
	const store = useUiStore();
	const dark = useStore(store, (state) => state.dark);
	function setDark(checked: boolean) {
		document.documentElement.classList.toggle("dark", checked);
		store.setState((state) => ({ ...state, dark: checked }));
		try {
			localStorage.setItem(themeKey, checked ? "dark" : "light");
		} catch {
			toast.info("Theme changed for this tab only.", { id: "theme" });
			return;
		}
		toast.success(checked ? "Dark mode enabled." : "Light mode enabled.", {
			id: "theme",
		});
	}
	return { dark, setDark };
}
