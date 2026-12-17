import { type HTMLMotionProps, useReducedMotion } from "motion/react";
import { useState } from "react";
import { isKeyboardInput } from "#/hooks/use-keyboard-input.ts";

export const onboardingEase = [0.23, 1, 0.32, 1] as const;

// Sample the input method once, so typing in a field doesn't restart its preview.
export function usePreviewMotion() {
	const [keyboard] = useState(isKeyboardInput);
	const reduced = useReducedMotion();

	return (
		rotate = 0,
		index = 0,
	): Pick<HTMLMotionProps<"div">, "initial" | "animate" | "transition"> => {
		const transform = `rotate(${rotate}deg)`;
		return {
			initial:
				reduced || keyboard
					? false
					: {
							opacity: 0,
							transform: `translateY(10px) ${transform} scale(0.98)`,
						},
			animate: {
				opacity: 1,
				transform: `translateY(0px) ${transform} scale(1)`,
			},
			transition: {
				duration: 0.26,
				delay: [0, 0.04, 0.09, 0.15][index],
				ease: onboardingEase,
			},
		};
	};
}
