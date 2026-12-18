import { useMutation } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Label } from "#/components/ui/label.tsx";
import { createWorkspace } from "#/functions/workspace.ts";
import { requireSessionRoute } from "#/lib/route-guards.ts";
import { workspaceOptions } from "#/store/workspace.ts";
import { newWorkspace } from "#/types/workspace.ts";

export const Route = createFileRoute("/onboarding")({
	loader: async ({ context }) => {
		const user = await requireSessionRoute({ context });
		if (await context.queryClient.fetchQuery(workspaceOptions(user.id)))
			throw redirect({ to: "/" });
	},
	component: CreateWorkspace,
});

function CreateWorkspace() {
	const create = useMutation({
		mutationFn: (name: string) =>
			createWorkspace({ data: newWorkspace.parse({ name }) }),
		onSuccess: () => window.location.assign("/"),
		onError: () => {
			toast.error(
				"Could not create a workspace. Check the name or try again later.",
				{ id: "create-workspace" },
			);
		},
	});
	return (
		<main className="grid min-h-svh place-items-center p-5">
			<form
				className="grid w-full max-w-[22rem] gap-4"
				onSubmit={(event) => {
					event.preventDefault();
					create.mutate(String(new FormData(event.currentTarget).get("name")));
				}}
			>
				<h1 className="mb-2 text-xl font-semibold tracking-[-0.02em]">
					Create a workspace
				</h1>
				<div className="grid gap-2">
					<Label htmlFor="name">Workspace name</Label>
					<Input
						id="name"
						name="name"
						required
						minLength={2}
						maxLength={80}
						placeholder="Your team or company"
					/>
				</div>
				<Button type="submit" size="lg" loading={create.isPending}>
					Create workspace
				</Button>
				<Link
					to="/join"
					className="text-center text-sm text-muted-foreground hover:text-foreground"
				>
					Join with an invite code
				</Link>
			</form>
		</main>
	);
}
