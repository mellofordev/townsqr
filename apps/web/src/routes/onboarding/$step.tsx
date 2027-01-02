import { useSuspenseQuery } from "@tanstack/react-query";
import {
	createFileRoute,
	Navigate,
	redirect,
	useRouterState,
} from "@tanstack/react-router";
import {
	workspaceListOptions,
	workspaceOptions,
} from "@townsqr/client/workspace";
import { useEffect, useState } from "react";
import { LogoIntro } from "#/features/onboarding/intro.tsx";
import { Scenes } from "#/features/onboarding/scenes.tsx";
import "#/features/onboarding/onboarding.css";
import {
	AgentsStep,
	AppearanceStep,
	ChannelsStep,
	InviteStep,
	type Photo,
	ProfileStep,
	StepDots,
} from "#/features/onboarding/step-forms.tsx";
import { isOnboardingStep, stepsFor } from "#/features/onboarding/steps.ts";
import { api } from "#/lib/api.ts";
import { requireSessionRoute } from "#/lib/route-guards.ts";
import { cn } from "#/lib/utils.ts";
import { applyDark, useDarkMode } from "#/store/theme.ts";

export const Route = createFileRoute("/onboarding/$step")({
	beforeLoad: async ({ context, params }) => {
		if (!isOnboardingStep(params.step))
			throw redirect({ to: "/onboarding/$step", params: { step: "profile" } });
		const user = await requireSessionRoute({ context });
		const { defaultSlug } = await context.queryClient.fetchQuery(
			workspaceListOptions(api, user.id),
		);
		if (!defaultSlug) throw redirect({ to: "/onboarding" });
		return {
			step: params.step,
			workspaceQuery: workspaceOptions(api, user.id, defaultSlug),
		};
	},
	loader: ({ context }) =>
		context.queryClient.ensureQueryData(context.workspaceQuery),
	component: Onboarding,
	head: () => ({ meta: [{ title: "Welcome to TownSqr | TownSqr" }] }),
});

const leaveLength = 420;

function Onboarding() {
	const { step, workspaceQuery } = Route.useRouteContext();
	const { data: workspace } = useSuspenseQuery(workspaceQuery);
	const navigate = Route.useNavigate();
	const intro = useRouterState({
		select: (state) => state.location.state.intro === true,
	});
	const [introDone, setIntroDone] = useState(!intro);
	const [name, setName] = useState(workspace.user.name);
	const [photo, setPhoto] = useState<Photo>();
	const [finishing, setFinishing] = useState(false);
	const dark = useDarkMode();
	useEffect(() => {
		if (!photo) return;
		return () => URL.revokeObjectURL(photo.url);
	}, [photo]);

	const steps = stepsFor(workspace.canManageWorkspace);
	function next() {
		const following = steps[steps.indexOf(step) + 1];
		if (following)
			void navigate({ to: "/onboarding/$step", params: { step: following } });
	}
	function finish() {
		setFinishing(true);
		const reduced = window.matchMedia(
			"(prefers-reduced-motion: reduce)",
		).matches;
		window.setTimeout(
			() =>
				void navigate({
					to: "/$workspace",
					params: { workspace: workspace.slug },
					replace: true,
				}),
			reduced ? 0 : leaveLength,
		);
	}

	if (!steps.includes(step))
		return (
			<Navigate to="/onboarding/$step" params={{ step: "profile" }} replace />
		);
	if (!introDone) return <LogoIntro onDone={() => setIntroDone(true)} />;
	return (
		<main
			className={cn(
				"grid min-h-svh lg:grid-cols-[minmax(28rem,1fr)_minmax(0,1.25fr)]",
				finishing && "ob-leaving",
			)}
		>
			<section className="relative flex items-center justify-center px-6 pt-16 pb-28 sm:px-12">
				<div key={step} className="w-full max-w-[22rem]">
					{step === "profile" && (
						<ProfileStep
							workspace={workspace}
							name={name}
							onNameChange={setName}
							photo={photo}
							onPhotoChange={(file) =>
								setPhoto({ file, url: URL.createObjectURL(file) })
							}
							onNext={next}
						/>
					)}
					{step === "agents" && (
						<AgentsStep workspace={workspace} onNext={next} />
					)}
					{step === "channels" && (
						<ChannelsStep workspace={workspace} onNext={next} />
					)}
					{step === "invite" && (
						<InviteStep workspace={workspace} onNext={next} />
					)}
					{step === "appearance" && (
						<AppearanceStep
							workspace={workspace}
							dark={dark}
							onDarkChange={applyDark}
							onFinish={finish}
							finishing={finishing}
						/>
					)}
				</div>
				<StepDots step={step} steps={steps} />
			</section>
			<aside
				aria-hidden="true"
				className="relative hidden overflow-hidden border-l bg-(--workspace) lg:block"
			>
				<Scenes step={step} />
			</aside>
		</main>
	);
}
