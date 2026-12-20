import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { toast } from "sonner";
import { authClient } from "#/lib/auth-client.ts";

export function useSignOut({ inviteCode }: { inviteCode?: string } = {}) {
	const client = useQueryClient();
	const router = useRouter();
	return useMutation({
		mutationFn: async () => {
			const result = await authClient.signOut();
			if (result.error) throw new Error("Sign out failed.");
		},
		onSuccess: async () => {
			await router.navigate({
				to: "/login",
				search: { inviteCode },
				replace: true,
			});
			client.clear();
		},
		onError: () => {
			toast.error("Could not sign out. Try again.", { id: "sign-out" });
		},
	});
}
