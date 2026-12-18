import { CheckCircleIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { Toaster as Sonner, toast } from "sonner";
import { useDarkMode } from "#/hooks/use-account.ts";

export function Toaster() {
	const { dark } = useDarkMode();
	return (
		<Sonner
			theme={dark ? "dark" : "light"}
			position="bottom-center"
			offset={24}
			mobileOffset={{ bottom: "max(16px, env(safe-area-inset-bottom))" }}
			duration={3500}
			gap={8}
			closeButton
			style={{ fontFamily: "inherit" }}
			icons={{
				success: <CheckCircleIcon weight="fill" size={18} className="text-emerald-700 dark:text-emerald-400" />,
				error: <WarningCircleIcon weight="fill" size={18} className="text-destructive" />,
			}}
			toastOptions={{
				closeButtonAriaLabel: "Dismiss notification",
				style: {
					background: "var(--popover)",
					color: "var(--popover-foreground)",
					borderColor: "var(--border)",
					borderRadius: 20,
					boxShadow: "var(--float)",
					padding: "12px 18px",
				},
			}}
		/>
	);
}

// Keep quick saves quiet until they finish. A slow save updates the same
// notification when it settles, even if its form has already closed.
export function mutationToast<T = unknown>({
	loading,
	success,
	error,
}: {
	loading: string;
	success: string | ((variables: T) => string);
	error: string | ((cause: Error) => string);
}) {
	return {
		onMutate() {
			return setTimeout(() => toast.loading(loading, { id: loading }), 600);
		},
		onSettled(
			_data: unknown,
			cause: Error | null,
			variables: T,
			timer?: ReturnType<typeof setTimeout>,
		) {
			clearTimeout(timer);
			if (cause) {
				toast.error(typeof error === "function" ? error(cause) : error, {
					id: loading, duration: 6000,
				});
			} else {
				toast.success(typeof success === "function" ? success(variables) : success, {
					id: loading, duration: 3500,
				});
			}
		},
	};
}
