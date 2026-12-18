import { useMutation } from "@tanstack/react-query";

import { toast } from "sonner";
import { authClient } from "#/lib/auth-client.ts";

export function useSignOut() {
	return useMutation({
		mutationFn: async () => {
			const result = await authClient.signOut();
			if (result.error) throw new Error("Sign out failed.");
		},
		onSuccess: () => window.location.replace("/login"),
		onError: () => {
			toast.error("Could not sign out. Try again.", { id: "sign-out" });
		},
	});
}
