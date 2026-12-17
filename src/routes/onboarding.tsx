import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { motion, useReducedMotion } from "motion/react";
import * as React from "react";
import { onboardingEase } from "#/components/onboarding/motion.ts";
import {
	FinalizingStep,
	type OnboardingData,
	type OnboardingStepId,
	onboardingSteps,
} from "#/components/onboarding/steps/index.ts";
import { isKeyboardInput } from "#/hooks/use-keyboard-input.ts";
import {
	completeOnboarding,
	onboardingStatusQueryKey,
	onboardingStatusQueryOptions,
	useOnboardingStatus,
} from "#/lib/onboarding.ts";

const DEFAULT_CHANNEL_NAMES = ["general", "announcements"];
type StepDirection = 1 | -1;

function focusNewStep(step: HTMLDivElement | null) {
	if (isKeyboardInput()) {
		step?.querySelector<HTMLElement>("input, textarea")?.focus();
	}
}

function createInviteCode() {
	const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
	const values = new Uint8Array(8);
	crypto.getRandomValues(values);

	return Array.from(values, (value) => alphabet[value % alphabet.length]).join(
		"",
	);
}

export const Route = createFileRoute("/onboarding")({
	loader: async ({ context }) => {
		const status = await context.queryClient.ensureQueryData(
			onboardingStatusQueryOptions(),
		);

		if (!status.isAuthenticated) {
			throw redirect({ to: "/login" });
		}

		if (status.organization) {
			throw redirect({ to: "/" });
		}
	},
	component: OnboardingPage,
	head: () => ({
		meta: [{ title: "Set up workspace | TownSqr" }],
	}),
});

function OnboardingPage() {
	useOnboardingStatus();

	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const [stepId, setStepId] = React.useState<OnboardingStepId>("workspace");
	const [data, setData] = React.useState<OnboardingData>({
		channelNames: DEFAULT_CHANNEL_NAMES,
		inviteCode: "",
		inviteEmails: [],
		organizationName: "",
		organizationType: "startup",
	});
	const [direction, setDirection] = React.useState<StepDirection | 0>(0);
	const [isFinalizing, setIsFinalizing] = React.useState(false);
	const [submissionError, setSubmissionError] = React.useState<string | null>(
		null,
	);
	const shouldReduceMotion = useReducedMotion();
	const currentStepIndex = Math.max(
		0,
		onboardingSteps.findIndex((step) => step.id === stepId),
	);
	const currentStep = onboardingSteps[currentStepIndex];
	const ActiveStep = currentStep.component;

	React.useEffect(() => {
		setData((currentData) => ({
			...currentData,
			inviteCode: currentData.inviteCode || createInviteCode(),
		}));
	}, []);

	function goToStep(
		nextStepId: OnboardingStepId,
		stepDirection: StepDirection,
	) {
		setSubmissionError(null);
		setDirection(isKeyboardInput() ? 0 : stepDirection);
		setStepId(nextStepId);
	}

	function handleBack() {
		const previousStep = onboardingSteps[currentStepIndex - 1];

		if (previousStep) {
			goToStep(previousStep.id, -1);
		}
	}

	async function finishOnboarding(nextData: OnboardingData) {
		setIsFinalizing(true);

		try {
			await completeOnboarding({
				data: {
					channelNames: nextData.channelNames,
					inviteCode: nextData.inviteCode,
					inviteEmails: nextData.inviteEmails,
					organizationName: nextData.organizationName,
					organizationType: nextData.organizationType,
				},
			});
			await queryClient.invalidateQueries({
				queryKey: onboardingStatusQueryKey,
			});
			await navigate({ to: "/" });
		} catch (caughtError) {
			setSubmissionError(
				caughtError instanceof Error
					? caughtError.message
					: "Could not finish setup.",
			);
			setIsFinalizing(false);
			setDirection(isKeyboardInput() ? 0 : -1);
			setStepId("invites");
		}
	}

	function handleContinue(partialData: Partial<OnboardingData>) {
		const nextData = {
			...data,
			...partialData,
		};
		const nextStep = onboardingSteps[currentStepIndex + 1];

		setData(nextData);

		if (nextStep) {
			goToStep(nextStep.id, 1);
			return;
		}

		void finishOnboarding(nextData);
	}

	if (isFinalizing) {
		return <FinalizingStep data={data} />;
	}

	return (
		<div className="overflow-x-clip">
			<motion.div
				ref={focusNewStep}
				key={stepId}
				initial={
					direction === 0
						? false
						: {
								opacity: 0,
								transform: `translateX(${shouldReduceMotion ? 0 : direction * 12}px)`,
							}
				}
				animate={{ opacity: 1, transform: "translateX(0px)" }}
				transition={{
					duration: shouldReduceMotion ? 0.1 : 0.24,
					ease: onboardingEase,
				}}
			>
				<ActiveStep
					data={data}
					onBack={handleBack}
					onContinue={handleContinue}
					submissionError={submissionError}
					stepNumber={currentStepIndex + 1}
					totalSteps={onboardingSteps.length}
				/>
			</motion.div>
		</div>
	);
}
