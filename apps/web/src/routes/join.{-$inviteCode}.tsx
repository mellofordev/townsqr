import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { sessionOptions } from "@townsqr/client/session";
import { joinWorkspace } from "@townsqr/contract/access";
import { toast } from "sonner";
import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Label } from "#/components/ui/label.tsx";
import { api } from "#/lib/api.ts";

export const Route = createFileRoute("/join/{-$inviteCode}")({
	beforeLoad: async ({ context, params }) => {
		if (!(await context.queryClient.fetchQuery(sessionOptions(api))))
			throw redirect({
				to: "/signup",
				search: { inviteCode: params.inviteCode },
			});
	},
	component: JoinWorkspace,
	head: () => ({ meta: [{ title: "Join a workspace | TownSqr" }] }),
});

function JoinWorkspace() {
	const { inviteCode } = Route.useParams();
	const navigate = Route.useNavigate();
	const client = useQueryClient();
	const join = useMutation({
		mutationFn: (code: string) =>
			api.workspaces.join(joinWorkspace.parse({ inviteCode: code })),
		onSuccess: async ({ slug }) => {
			await client.invalidateQueries();
			await navigate({ to: "/$workspace", params: { workspace: slug } });
		},
		onError: () => {
			toast.error(
				"Check the invite code and sign in with the email address that was invited.",
				{
					id: "join-workspace",
				},
			);
		},
	});
	return (
		<main className="grid min-h-svh place-items-center p-5">
			<form
				className="grid w-full max-w-[22rem] gap-4"
				onSubmit={(event) => {
					event.preventDefault();
					join.mutate(String(new FormData(event.currentTarget).get("code")));
				}}
			>
				<h1 className="mb-2 text-xl font-semibold tracking-[-0.02em]">
					Join a workspace
				</h1>
				<div className="grid gap-2">
					<Label htmlFor="code">Invite code</Label>
					<Input
						id="code"
						name="code"
						defaultValue={inviteCode}
						required
						minLength={6}
						maxLength={24}
						autoCapitalize="characters"
						autoComplete="off"
					/>
				</div>
				<Button type="submit" size="lg" loading={join.isPending}>
					Join workspace
				</Button>
				<Link
					to="/"
					className="text-center text-sm text-muted-foreground hover:text-foreground"
				>
					Back to TownSqr
				</Link>
			</form>
		</main>
	);
}
