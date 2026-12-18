import { toast } from "sonner";

// Keep quick saves quiet until they finish. A slow save updates the same
// notification when it settles, even if its form has already closed.
export function mutationToast<T = unknown>({
	loading,
	getId,
	success,
	error,
}: {
	loading: string;
	getId?: (variables: T) => string;
	success: string | ((variables: T) => string);
	error: string | ((cause: Error, variables: T) => string);
}) {
	return {
		onMutate(variables: T) {
			const id = getId?.(variables) ?? loading;
			return setTimeout(() => toast.loading(loading, { id }), 600);
		},
		onSettled(
			_data: unknown,
			cause: Error | null,
			variables: T,
			timer?: ReturnType<typeof setTimeout>,
		) {
			clearTimeout(timer);
			const id = getId?.(variables) ?? loading;
			if (cause) {
				toast.error(
					typeof error === "function" ? error(cause, variables) : error,
					{
						id,
						duration: 6000,
					},
				);
			} else {
				toast.success(
					typeof success === "function" ? success(variables) : success,
					{
						id,
						duration: 3500,
					},
				);
			}
		},
	};
}
