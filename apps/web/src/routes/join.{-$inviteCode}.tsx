import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { invitePreviewOptions } from "@townsqr/client/access";
import { sessionOptions } from "@townsqr/client/session";
import { workspaceListOptions } from "@townsqr/client/workspace";
import { type InvitePreview, joinWorkspace } from "@townsqr/contract/access";
import { toast } from "sonner";
import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import {
	CenteredStep,
	Field,
	fieldClass,
	stagger,
} from "#/features/onboarding/centered-step.tsx";
import { useSignOut } from "#/hooks/use-account.ts";
import { api } from "#/lib/api.ts";
import { cn } from "#/lib/utils.ts";

export const Route = createFileRoute("/join/{-$inviteCode}")({
	beforeLoad: async ({ context, params }) => {
		const user = await context.queryClient.fetchQuery(sessionOptions(api));
		if (!user)
			throw redirect({
				to: "/signup",
				search: { inviteCode: params.inviteCode },
			});
		return { user };
	},
	loader: async ({ context, params }) => {
		const [{ items }, invite] = await Promise.all([
			context.queryClient.fetchQuery(
				workspaceListOptions(api, context.user.id),
			),
			params.inviteCode
				? context.queryClient
						.ensureQueryData(invitePreviewOptions(api, params.inviteCode))
						.catch(() => null)
				: null,
		]);
		if (invite && items.some((item) => item.slug === invite.slug))
			throw redirect({ to: "/$workspace", params: { workspace: invite.slug } });
		return { firstWorkspace: !items.length, invite };
	},
	component: JoinWorkspace,
	head: () => ({ meta: [{ title: "Join a workspace | TownSqr" }] }),
});

function inviteDescription(invite: InvitePreview) {
	return invite.inviter
		? `${invite.inviter} invited you to collaborate in ${invite.workspace}`
		: `You’ve been invited to collaborate in ${invite.workspace}`;
}

function JoinWorkspace() {
	const { inviteCode } = Route.useParams();
	const { user } = Route.useRouteContext();
	const { firstWorkspace, invite } = Route.useLoaderData();
	const navigate = Route.useNavigate();
	const client = useQueryClient();
	const signOut = useSignOut({ inviteCode });
	const join = useMutation({
		mutationFn: (code: string) =>
			api.workspaces.join(joinWorkspace.parse({ inviteCode: code })),
		onSuccess: async ({ slug }) => {
			await client.invalidateQueries();
			if (firstWorkspace)
				await navigate({
					to: "/onboarding/$step",
					params: { step: "profile" },
					state: { intro: true },
				});
			else await navigate({ to: "/$workspace", params: { workspace: slug } });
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
	const wrongAccount =
		invite?.email && invite.email !== user.email.toLowerCase();
	if (invite && inviteCode)
		return (
			<CenteredStep
				title={`Join ${invite.workspace}`}
				description={inviteDescription(invite)}
				footer={
					<>
						<p>Signed in as {user.email}</p>
						<Button
							variant="link"
							size="xs"
							className="text-muted-foreground hover:text-foreground"
							loading={signOut.isPending}
							onClick={() => signOut.mutate()}
						>
							Use a different account
						</Button>
					</>
				}
			>
				<div className="grid gap-4">
					{wrongAccount ? (
						<p
							role="alert"
							className="ob-enter rounded-xl bg-destructive/8 px-3.5 py-3 text-sm [overflow-wrap:anywhere]"
							style={stagger(3)}
						>
							This invitation is for {invite.email}. Sign in with that email
							address to accept it.
						</p>
					) : (
						<Button
							className="ob-enter h-10 w-full text-md"
							style={stagger(3)}
							loading={join.isPending}
							onClick={() => join.mutate(inviteCode)}
						>
							Join {invite.workspace}
						</Button>
					)}
					<Link
						to="/"
						className="ob-enter text-center text-sm text-muted-foreground hover:text-foreground"
						style={stagger(4)}
					>
						Back to TownSqr
					</Link>
				</div>
			</CenteredStep>
		);
	return (
		<CenteredStep
			title="Join a workspace"
			description={
				inviteCode
					? "This invite has expired or is no longer valid. Ask your team for a new one, or enter another code."
					: "Enter the invite code your team shared with you"
			}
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
