import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { newWorkspace } from "@townsqr/contract/workspace";
import { toast } from "sonner";
import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Label } from "#/components/ui/label.tsx";
import { api } from "#/lib/api.ts";
import { defaultWorkspace } from "#/lib/route-guards.ts";

export const Route = createFileRoute("/onboarding")({
	beforeLoad: async ({ context }) => {
		const slug = await defaultWorkspace({ context });
		if (slug)
			throw redirect({ to: "/$workspace", params: { workspace: slug } });
	},
	component: CreateWorkspace,
	head: () => ({ meta: [{ title: "Create a workspace | TownSqr" }] }),
});

function CreateWorkspace() {
	const navigate = Route.useNavigate();
	const client = useQueryClient();
	const create = useMutation({
		mutationFn: (name: string) =>
			api.workspaces.create(newWorkspace.parse({ name })),
		onSuccess: async ({ slug }) => {
			await client.invalidateQueries();
			await navigate({ to: "/$workspace", params: { workspace: slug } });
		},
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
					to="/join/{-$inviteCode}"
					className="text-center text-sm text-muted-foreground hover:text-foreground"
				>
					Join with an invite code
				</Link>
			</form>
		</main>
	);
}
