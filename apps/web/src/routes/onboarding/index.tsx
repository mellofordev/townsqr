import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { sessionOptions } from "@townsqr/client/session";
import { hasErrorCode } from "@townsqr/contract/errors";
import { slugify } from "@townsqr/contract/model";
import { reservedSlugs, workspaceSlug } from "@townsqr/contract/workspace";
import { useState } from "react";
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
import { defaultWorkspace } from "#/lib/route-guards.ts";
import { cn } from "#/lib/utils.ts";

export const Route = createFileRoute("/onboarding/")({
	beforeLoad: async ({ context }) => {
		const slug = await defaultWorkspace({ context });
		if (slug)
			throw redirect({ to: "/$workspace", params: { workspace: slug } });
	},
	loader: ({ context }) =>
		context.queryClient.ensureQueryData(sessionOptions(api)),
	component: CreateWorkspace,
	head: () => ({ meta: [{ title: "Create a workspace | TownSqr" }] }),
});

function typedSlug(value: string) {
	return value
		.toLowerCase()
		.replace(/[^a-z0-9-]+/g, "-")
		.replace(/-{2,}/g, "-")
		.replace(/^-/, "")
		.slice(0, 48);
}

function CreateWorkspace() {
	const user = Route.useLoaderData();
	const navigate = Route.useNavigate();
	const client = useQueryClient();
	const signOut = useSignOut();
	const [name, setName] = useState("");
	const [customSlug, setCustomSlug] = useState<string>();
	const [slugError, setSlugError] = useState<string>();
	const slug = (customSlug ?? slugify(name)).replace(/-$/, "");
	const create = useMutation({
		mutationFn: () => api.workspaces.create({ name: name.trim(), slug }),
		onSuccess: async () => {
			await client.invalidateQueries();
			await navigate({
				to: "/onboarding/$step",
				params: { step: "profile" },
				state: { intro: true },
			});
		},
		onError: (error) => {
			if (hasErrorCode(error, "WORKSPACE_SLUG_TAKEN"))
				return setSlugError("That URL is taken. Try another one.");
			toast.error("Could not create the workspace. Try again.", {
				id: "create-workspace",
			});
		},
	});
	return (
		<CenteredStep
			title="Create a workspace"
			description="Posts, conversations and calls for your team"
			footer={
				<>
					<p>Signed in as {user?.name}</p>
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
			<form
				className="grid gap-5"
				onSubmit={(event) => {
					event.preventDefault();
					if (!workspaceSlug.safeParse(slug).success)
						return setSlugError(
							reservedSlugs.has(slug)
								? "This URL is reserved. Try another one."
								: "Use lowercase letters, numbers and dashes.",
						);
					create.mutate();
				}}
			>
				<Field label="Workspace name" htmlFor="workspace-name" index={3}>
					<Input
						id="workspace-name"
						value={name}
						onChange={(event) => {
							setName(event.target.value);
							setSlugError(undefined);
						}}
						className={fieldClass}
						placeholder="Acme Inc."
						required
						minLength={2}
						maxLength={80}
					/>
				</Field>
				<Field label="Workspace URL" htmlFor="workspace-slug" index={4}>
					<div
						className={cn(
							"flex h-10 items-center rounded-xl bg-(--field) ui-control focus-within:bg-(--field-focus) focus-within:ring-2 focus-within:ring-ring/40 pointer-coarse:h-11",
							slugError &&
								"bg-destructive/8 ring-2 ring-destructive/30 focus-within:ring-destructive/40",
						)}
					>
						<span className="shrink-0 border-r py-1 pr-2.5 pl-3.5 text-md text-muted-foreground">
							{window.location.host}/
						</span>
						<Input
							id="workspace-slug"
							value={customSlug ?? slugify(name)}
							onChange={(event) => {
								setCustomSlug(typedSlug(event.target.value));
								setSlugError(undefined);
							}}
							aria-invalid={slugError ? true : undefined}
							aria-describedby={slugError ? "workspace-slug-error" : undefined}
							className="h-full rounded-none bg-transparent px-2.5 focus-visible:bg-transparent focus-visible:ring-0 aria-invalid:bg-transparent"
							placeholder="acme"
							required
							autoCapitalize="none"
							spellCheck={false}
						/>
					</div>
					{slugError && (
						<p
							id="workspace-slug-error"
							className="text-sm text-destructive-foreground"
						>
							{slugError}
						</p>
					)}
				</Field>
				<Button
					type="submit"
					className="ob-enter mt-2 h-10 w-full text-md"
					style={stagger(5)}
					loading={create.isPending}
				>
					Create workspace
				</Button>
				<Link
					to="/join/{-$inviteCode}"
					className="ob-enter text-center text-sm text-muted-foreground hover:text-foreground"
					style={stagger(6)}
				>
					Have an invite? Join a workspace
				</Link>
			</form>
		</CenteredStep>
	);
}
