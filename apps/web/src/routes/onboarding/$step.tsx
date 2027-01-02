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
				"grid h-svh grid-rows-[minmax(0,1fr)] lg:grid-cols-[minmax(28rem,1fr)_minmax(0,1.25fr)]",
				finishing && "ob-leaving",
			)}
		>
			<section className="flex min-h-0 flex-col pt-(--titlebar-height)">
				<div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-6 mask-[linear-gradient(transparent,black_1.5rem,black_calc(100%-1.5rem),transparent)] sm:px-12">
					<div key={step} className="m-auto w-full max-w-[22rem] py-6">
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
