import { motion } from "motion/react";
import { usePreviewMotion } from "../motion.ts";

interface Step3PreviewProps {
	inviteCode: string;
}

export function Step3Preview({ inviteCode }: Step3PreviewProps) {
	const previewMotion = usePreviewMotion();

	return (
		<>
			<h2 className="max-w-xl text-5xl leading-[1.05] font-semibold tracking-normal">
				Bring the first people in.
			</h2>

			<div className="relative mt-12 h-[460px]">
				<motion.div
					className="absolute top-8 left-14 size-40 rounded-full bg-sky-100/70 shadow-[0_22px_55px_rgba(15,23,42,0.1)] ring-1 ring-foreground/5"
					{...previewMotion(-7, 0)}
				>
					<img
						alt="Invited teammate avatar"
						className="h-full w-full object-contain"
						decoding="async"
						src="/faces/face1.png"
					/>
				</motion.div>

				<motion.div
					className="absolute top-24 right-28 size-40 rounded-full bg-emerald-100/70 shadow-[0_22px_55px_rgba(15,23,42,0.1)] ring-1 ring-foreground/5"
					{...previewMotion(6, 1)}
				>
					<img
						alt="Invited teammate avatar"
						className="h-full w-full object-contain"
						decoding="async"
						src="/faces/face2.png"
					/>
				</motion.div>

				<motion.div
					className="absolute bottom-12 left-48 size-40 rounded-full bg-amber-50 shadow-[0_22px_55px_rgba(15,23,42,0.1)] ring-1 ring-foreground/5"
					{...previewMotion(2, 2)}
				>
					<img
						alt="Invited teammate avatar"
						className="h-full w-full object-contain"
						decoding="async"
						src="/faces/face3.png"
					/>
				</motion.div>

				<motion.div
					className="absolute top-8 right-4 w-64 rounded-2xl bg-background/95 px-5 py-4 shadow-[0_18px_55px_rgba(15,23,42,0.12)] ring-1 ring-foreground/5 backdrop-blur"
					{...previewMotion(2, 3)}
				>
					<p className="text-[0.68rem] font-semibold tracking-[0.16em] text-muted-foreground/70 uppercase">
						Invite Code
					</p>
					<p className="mt-3 font-mono text-2xl font-semibold tracking-[0.18em]">
						{inviteCode || "--------"}
					</p>
				</motion.div>
			</div>
		</>
	);
}
