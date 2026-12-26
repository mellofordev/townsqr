import type { CSSProperties } from "react";

const walkers = [
	{ from: 290, to: 372, y: 798, size: 1.05, tone: "#3b3633", hem: -6.5 },
	{ from: 1015, to: 942, y: 818, size: 1.2, tone: "#4c3f38", hem: -6.5 },
	{ from: 548, to: 615, y: 842, size: 1.32, tone: "#3e3d40", hem: -6.5 },
	{ from: 531, to: 598, y: 846, size: 1.3, tone: "#5e4540", hem: -3.6 },
	{ from: 762, to: 730, y: 776, size: 0.82, tone: "#3b3633", hem: -6.5 },
];

const birds = [
	{ x: 0, y: 0, size: 1 },
	{ x: -15, y: 6, size: 0.85 },
	{ x: -27, y: -4, size: 0.9 },
];

function Walker({ from, to, y, size, tone, hem }: (typeof walkers)[number]) {
	const facing = to < from ? -1 : 1;
	return (
		<g
			className="ob-walker"
			style={
				{
					"--from": `${from}px`,
					"--to": `${to}px`,
					"--y": `${y}px`,
					"--phase": `${-((from * 7) % 450)}ms`,
				} as CSSProperties
			}
		>
			<ellipse rx={4.5 * size} ry={0.9 * size} fill="#5a4a3a" opacity={0.22} />
			<g transform={`scale(${facing * size} ${size})`}>
				<g className="ob-stride" fill={tone} stroke={tone}>
					<line className="ob-leg" x1={-0.7} y1={-6.8} x2={-0.7} y2={0} />
					<line className="ob-leg" x1={0.7} y1={-6.8} x2={0.7} y2={0} />
					<path
						stroke="none"
						d={`M-1.8 -15.2Q0 -16.4 1.8 -15.2L2.6 ${hem}L-2.4 ${hem}Z`}
					/>
					<circle stroke="none" cx={0.3} cy={-17.6} r={1.9} />
				</g>
			</g>
		</g>
	);
}

export function TownLife() {
	return (
		<svg
			viewBox="0 0 1485 1059"
			aria-hidden="true"
			className="ob-intro-life absolute inset-0 size-full"
		>
			<filter id="ob-intro-soft">
				<feGaussianBlur stdDeviation={0.45} />
			</filter>
			<g filter="url(#ob-intro-soft)">
				{walkers.map((walker) => (
					<Walker key={walker.from} {...walker} />
				))}
				<g className="ob-flock">
					{birds.map((bird, i) => (
						<g
							key={bird.x}
							transform={`translate(${bird.x} ${bird.y}) scale(${bird.size})`}
						>
							<path
								className="ob-wing"
								style={{ "--i": i } as CSSProperties}
								d="M-5 0Q-2.5 -2.6 0 0Q2.5 -2.6 5 0"
								fill="none"
								stroke="#55565a"
								strokeWidth={0.9}
								strokeLinecap="round"
							/>
						</g>
					))}
				</g>
			</g>
		</svg>
	);
}
