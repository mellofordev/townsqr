import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { sessionOptions } from "@townsqr/client/session";
import { joinWorkspace } from "@townsqr/contract/access";
import { toast } from "sonner";
import {
	CenteredStep,
	Field,
	fieldClass,
	stagger,
} from "#/components/onboarding/shell.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { api } from "#/lib/api.ts";
import { cn } from "#/lib/utils.ts";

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
		<CenteredStep
			logo
			title="Join a workspace"
			description="Enter the invite code your team shared with you"
		>
			<form
				className="grid gap-5"
				onSubmit={(event) => {
					event.preventDefault();
					join.mutate(String(new FormData(event.currentTarget).get("code")));
				}}
			>
				<Field label="Invite code" htmlFor="code" index={3}>
					<Input
						id="code"
						name="code"
						defaultValue={inviteCode}
						className={cn(fieldClass, "font-mono tracking-wider")}
						required
						minLength={6}
						maxLength={24}
						autoCapitalize="characters"
						autoComplete="off"
					/>
				</Field>
				<Button
					type="submit"
					className="ob-enter mt-2 h-10 w-full text-md"
					style={stagger(4)}
					loading={join.isPending}
				>
					Join workspace
				</Button>
				<Link
					to="/"
					className="ob-enter text-center text-sm text-muted-foreground hover:text-foreground"
					style={stagger(5)}
				>
					Back to TownSqr
				</Link>
			</form>
		</CenteredStep>
	);
}
