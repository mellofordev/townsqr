import { ArrowLeftIcon } from "@phosphor-icons/react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
	directMessageOptions,
	inboxOptions,
} from "@townsqr/client/direct-messages";
import { Avatar } from "#/components/avatar.tsx";
import {
	ContactList,
	label,
	useDirectory,
} from "#/components/dm/contact-list.tsx";
import { DirectConversation } from "#/components/dm/direct-conversation.tsx";
import { Button, buttonVariants } from "#/components/ui/button.tsx";
import { WorkspacePanel } from "#/components/workspace/shell.tsx";
import { api } from "#/lib/api.ts";
import { cn } from "#/lib/utils.ts";
import { useWorkspace } from "#/store/workspace.ts";

export const Route = createFileRoute("/$workspace/dm/{-$memberId}")({
	loader: async ({ context: { queryClient, workspace }, params }) => {
		const peer =
			!params.memberId || params.memberId === "self" ? null : params.memberId;
		await Promise.all([
			queryClient.prefetchQuery(inboxOptions(api, workspace)),
			queryClient.prefetchQuery(directMessageOptions(api, workspace, peer)),
		]);
	},
	component: DirectMessages,
	head: () => ({ meta: [{ title: "Direct messages | TownSqr" }] }),
});

function DirectMessages() {
	const workspace = useWorkspace();
	const { directory, people, current, to } = useDirectory();
	function renderConversation() {
		if (directory.isPending)
			return (
				<p className="m-auto text-sm text-muted-foreground">Loading people…</p>
			);
		if (directory.isError)
			return (
				<Button
					className="m-auto"
					variant="outline"
					onClick={() => void directory.refetch()}
				>
					Couldn’t load people. Try again
				</Button>
			);
		if (!current)
			return (
				<div className="m-auto grid justify-items-center gap-3 text-sm text-muted-foreground">
					This person is no longer in your workspace.
					<Link
						to="/$workspace/dm/{-$memberId}"
						params={{ workspace: workspace.slug }}
						className={buttonVariants({ variant: "outline" })}
					>
						All people
					</Link>
				</div>
			);
		return (
			<>
				{!to && (
					<div className="mt-12 flex min-h-0 flex-1 flex-col px-3 py-2 md:hidden">
						<ContactList people={people} current={current} />
					</div>
				)}
				<section
					className={cn(
						"mt-12 flex min-h-0 flex-1 flex-col",
						!to && "hidden md:flex",
					)}
				>
					<DirectConversation workspace={workspace} person={current} />
				</section>
			</>
		);
	}

	return (
		<WorkspacePanel
			title={
				<>
					{to && (
						<Link
							to="/$workspace/dm/{-$memberId}"
							params={{ workspace: workspace.slug }}
							aria-label="All people"
							className={buttonVariants({
								variant: "ghost",
								size: "icon-sm",
								className: "md:hidden",
							})}
						>
							<ArrowLeftIcon />
						</Link>
					)}
					{(!to || !current) && (
						<h1
							className={cn(
								"truncate px-1 text-md font-medium",
								current && "md:hidden",
							)}
						>
							Direct messages
						</h1>
					)}
					{current && (
						<h1
							className={cn(
								"flex min-w-0 items-center gap-2 px-1 text-md font-medium",
								!to && "hidden md:flex",
							)}
						>
							<Avatar name={current.name} image={current.image} small />
							<span className="truncate">{label(current)}</span>
						</h1>
					)}
				</>
			}
		>
			{renderConversation()}
		</WorkspacePanel>
	);
}
