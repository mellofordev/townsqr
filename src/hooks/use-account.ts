import { useMutation } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { authClient } from "#/lib/auth-client.ts";

export function useSignOut() {
	return useMutation({
		mutationFn: async () => {
			const result = await authClient.signOut();
			if (result.error) throw new Error("Sign out failed.");
		},
		onSuccess: () => window.location.replace("/login"),
	});
}

function subscribeTheme(notify: () => void) {
	window.addEventListener("townsqr-theme", notify);
	return () => window.removeEventListener("townsqr-theme", notify);
}

export function useDarkMode() {
	const dark = useSyncExternalStore(
		subscribeTheme,
		() => document.documentElement.classList.contains("dark"),
		() => false,
	);
	function setDark(checked: boolean) {
		document.documentElement.classList.toggle("dark", checked);
		window.dispatchEvent(new Event("townsqr-theme"));
		try {
			localStorage.setItem("townsqr-theme", checked ? "dark" : "light");
		} catch {
			// Private browsing may disable storage. Keep the current tab usable.
		}
	}
	return { dark, setDark };
}
