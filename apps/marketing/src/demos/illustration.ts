// A cue appears at data-enter (seconds) and disappears at data-leave.
// Without motion or scripting the illustration shows the finished result.
export function animateIllustration(scene: HTMLElement) {
	const button = scene.querySelector<HTMLButtonElement>(":scope > button");
	if (!button) return;
	const motion = matchMedia("(prefers-reduced-motion: reduce)");
	const seconds = Number(scene.dataset.seconds);
	const once = scene.hasAttribute("data-once");
	const ease = getComputedStyle(scene).getPropertyValue("--ui-ease-out");
	let animations: Animation[] = [];
	let visible = false;
	let paused = false;
	let finished = false;

	const updateButton = () => {
		button.toggleAttribute("data-paused", paused);
		button.toggleAttribute("data-replay", finished);
		let action = paused ? "Play" : "Pause";
		if (finished) action = "Replay";
		button.setAttribute(
			"aria-label",
			`${action} ${button.dataset.name} animation`,
		);
	};

	const choices = Array.from(
		scene.querySelectorAll<HTMLButtonElement>(
			"button[data-agent][aria-controls]",
		),
		(control) => ({
			control,
			panel: document.getElementById(
				control.getAttribute("aria-controls") ?? "",
			),
		}),
	);
	let current = 0;

	function sync() {
		if (finished) return;
		const playing = visible && !paused && !document.hidden && !motion.matches;
		for (const animation of animations) {
			if (playing) animation.play();
			else animation.pause();
		}
	}

	const setup = () => {
		for (const animation of animations) {
			animation.onfinish = null;
			animation.cancel();
		}
		animations = [];
		finished = false;
		updateButton();
		scene.toggleAttribute("data-motion", !motion.matches);
		button.hidden = motion.matches;
		// Keep every example in the grid for sizing, but only play the chosen one.
		const example = choices[current]?.panel ?? scene;
		for (const [i, { control, panel }] of choices.entries()) {
			control.setAttribute("aria-pressed", String(current === i));
			panel?.setAttribute("aria-hidden", String(current !== i));
		}
		if (motion.matches || paused) return sync();

		if (example !== scene) {
			// Use the same pausable clock as the reply, including the reading time.
			const cycle = example.animate(
				[
					{ opacity: 0, easing: ease },
					{ opacity: 1, offset: 0.22 / seconds },
					{ opacity: 1, offset: 1 - 0.22 / seconds },
					{ opacity: 0 },
				],
				{ duration: seconds * 1000, fill: "both" },
			);
			cycle.onfinish = () => {
				current = (current + 1) % choices.length;
				setup();
			};
			animations.push(cycle);
		}

		// Include CSS paths and spinners in the same pause/resume timeline.
		for (const animation of example.getAnimations({ subtree: true })) {
			if (animation instanceof CSSAnimation) animations.push(animation);
		}
		for (const cue of example.querySelectorAll<HTMLElement>(
			"[data-enter], [data-leave]",
		)) {
			const { enter, leave } = cue.dataset;
			const show = { opacity: 1, transform: "none" };
			const hide = {
				opacity: 0,
				transform: cue.hasAttribute("data-rise") ? "translateY(8px)" : "none",
			};
			const from = enter ? Number(enter) : 0;
			const to = leave ? Number(leave) : seconds - 0.4;
			const frames: Keyframe[] = [];
			if (enter) {
				frames.push(
					{ ...hide, offset: 0 },
					{ ...hide, offset: from / seconds, easing: ease },
					{ ...show, offset: (from + 0.35) / seconds },
				);
			} else {
				frames.push({ ...show, offset: 0 });
			}
			if (!once || leave) {
				frames.push(
					{ ...show, offset: to / seconds },
					{ ...hide, offset: (to + 0.22) / seconds },
				);
			}
			if (!once && !enter)
				frames.push({ ...hide, offset: (seconds - 0.18) / seconds });
			const hiddenAtEnd = once ? leave : enter;
			frames.push({ ...(hiddenAtEnd ? hide : show), offset: 1 });
			animations.push(
				cue.animate(frames, {
					duration: seconds * 1000,
					iterations: once ? 1 : Infinity,
				}),
			);
		}
		if (once && animations[0]) {
			animations[0].onfinish = () => {
				finished = true;
				paused = false;
				updateButton();
			};
		}
		sync();
	};

	for (const [i, { control }] of choices.entries()) {
		control.disabled = false;
		control.addEventListener("click", () => {
			current = i;
			setup();
		});
	}
	button.addEventListener("click", () => {
		if (finished) return setup();
		paused = !paused;
		updateButton();
		if (!paused && !animations.length) setup();
		else sync();
	});
	new IntersectionObserver(
		([entry]) => {
			visible = (entry?.intersectionRatio ?? 0) >= 0.15;
			sync();
		},
		{ threshold: 0.15 },
	).observe(scene);
	document.addEventListener("visibilitychange", sync);
	motion.addEventListener("change", setup);
	setup();
}
