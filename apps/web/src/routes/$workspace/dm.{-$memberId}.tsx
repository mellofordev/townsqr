import { createFileRoute, Link } from "@tanstack/react-router";
import {
	directMessageOptions,
	inboxOptions,
} from "@townsqr/client/direct-messages";
import { PoweredBy } from "#/components/agent-logo.tsx";
import { Avatar } from "#/components/avatar.tsx";
import { ArrowLeftIcon } from "#/components/icons.tsx";
import { Button, buttonVariants } from "#/components/ui/button.tsx";
import {
	ContactList,
	label,
	useDirectory,
} from "#/features/dm/contact-list.tsx";
import { DirectConversation } from "#/features/dm/direct-conversation.tsx";
import {
	useNavigationControls,
	WorkspacePanel,
} from "#/features/workspace/shell.tsx";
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
	head: () => ({ meta: [{ title: "Messages | TownSqr" }] }),
});

function DirectMessages() {
	const workspace = useWorkspace();
	const controls = useNavigationControls();
	const { directory, people, current, to } = useDirectory();
	function renderList() {
		if (directory.isPending)
			return (
				<p className="px-2 py-3 text-sm text-muted-foreground">
					Loading people…
				</p>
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
		return <ContactList people={people} current={current} />;
	}
	function renderConversation() {
		if (directory.isPending || directory.isError) return null;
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
		return <DirectConversation workspace={workspace} person={current} />;
	}

	return (
		<div className="flex min-h-0 flex-1">
			<aside
				aria-label="Conversations"
				className={cn(
					"flex min-h-0 w-full flex-col md:w-72 md:shrink-0 md:border-r",
					to && "max-md:hidden",
				)}
			>
				<header className="flex h-12 shrink-0 items-center gap-1 px-2 md:h-(--panel-header)">
					{controls}
					<h1 className="truncate px-2 text-md font-medium">Messages</h1>
				</header>
				<div className="flex min-h-0 flex-1 flex-col px-2 pb-2">
					{renderList()}
				</div>
			</aside>
			<div
				className={cn(
					"relative flex min-w-0 flex-1 flex-col",
					!to && "max-md:hidden",
				)}
			>
				<WorkspacePanel
					leading={
						<>
							<Link
								to="/$workspace/dm/{-$memberId}"
								params={{ workspace: workspace.slug }}
								aria-label="All conversations"
								className={buttonVariants({
									variant: "ghost",
									size: "icon-sm",
									className: "md:hidden",
								})}
							>
								<ArrowLeftIcon />
							</Link>
							{current && (
								<h2 className="flex min-w-0 items-center gap-2 px-1 text-md font-medium">
									<Avatar
										name={current.name}
										image={current.image}
										agent={current.agent?.kind}
										small
									/>
									<span className="truncate">{label(current)}</span>
									{current.agent && (
										<PoweredBy
											kind={current.agent.kind}
											className="text-sm font-normal"
										/>
									)}
								</h2>
							)}
						</>
					}
				>
					<section className="mt-12 flex min-h-0 flex-1 flex-col">
						{renderConversation()}
					</section>
				</WorkspacePanel>
			</div>
		</div>
	);
}
