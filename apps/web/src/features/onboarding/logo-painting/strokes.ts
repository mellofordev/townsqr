export type Stroke = {
	path: string;
	width: number;
	from: number;
	to: number;
};

// Paths trace the tower on a 900 × 900 tile. A stroke uncovers the picture
// underneath it, so it only has to pass over the right place.
function sequence(
	paths: [path: string, width: number][],
	overlap: number,
): Stroke[] {
	const step = 1 / (paths.length + overlap);
	return paths.map(([path, width], i) => ({
		path,
		width,
		from: i * step,
		to: (i + 1 + overlap) * step,
	}));
}

export const pencil = sequence(
	[
		["M449 6V884", 18],
		["M10 857H890", 22],
		["M238 505L234 862", 24],
		["M658 495L663 862", 24],
		["M188 465H708", 30],
		["M228 494H672", 30],
		["M216 464C300 445 262 385 334 342", 34],
		["M682 464C598 445 636 385 566 342", 34],
		["M296 344H584", 26],
		["M350 340V262", 26],
		["M549 340V262", 26],
		["M314 268H582", 26],
		["M368 332V292Q380 270 392 292V332", 22],
		["M426 326V290Q449 256 473 290V326", 22],
		["M506 332V292Q518 270 531 292V332", 22],
		["M352 262C326 214 352 172 404 160", 32],
		["M548 262C572 214 548 172 496 160", 32],
		["M388 160H512", 24],
		["M400 127H500", 22],
		["M406 124C424 116 430 104 434 92", 26],
		["M492 124C474 116 468 104 464 92", 26],
		["M449 98A22 22 0 1 1 450 98", 24],
		["M438 60L449 10L460 60", 20],
		["M409 628V556Q449 476 491 556V628", 30],
		["M427 616V556Q449 512 473 556V616", 24],
		["M390 621H508", 28],
		["M402 162C392 200 392 236 408 262", 24],
		["M496 162C506 200 506 236 490 262", 24],
		["M404 338C384 398 366 432 336 456", 34],
		["M498 338C524 398 546 432 592 456", 34],
		["M262 404Q449 372 640 404", 30],
		["M344 214Q449 192 552 214", 28],
		["M305 488V850", 24],
		["M592 488V850", 24],
		["M660 500L560 600M660 570L545 690M660 650L545 770M660 730L545 850", 78],
		["M540 180L520 250M610 370L560 440M540 290V330", 70],
	],
	3,
);

function scrub(
	[left, top, right, bottom]: [number, number, number, number],
	gap: number,
	tilt: number,
) {
	const points = [`M${left} ${top + tilt}`];
	for (let y = top, side = 1; y < bottom; y += gap, side = 1 - side)
		points.push(side ? `L${right} ${y - tilt}` : `L${left} ${y + tilt}`);
	return points.join("");
}

function scrubUpright(
	[left, top, right, bottom]: [number, number, number, number],
	gap: number,
	tilt: number,
) {
	const points = [`M${left - tilt} ${bottom}`];
	for (let x = left, side = 1; x < right; x += gap, side = 1 - side)
		points.push(side ? `L${x + tilt} ${top}` : `L${x - tilt} ${bottom}`);
	return points.join("");
}

export const brush: Stroke[] = [
	{ path: scrub([-40, -20, 420, 330], 44, 46), width: 116, from: 0, to: 0.3 },
	{ path: scrub([940, 0, 480, 360], 44, -46), width: 116, from: 0.1, to: 0.4 },
	{
		path: scrub([-40, 330, 215, 850], 46, 30),
		width: 112,
		from: 0.24,
		to: 0.56,
	},
	{
		path: scrub([940, 350, 690, 850], 46, -30),
		width: 112,
		from: 0.32,
		to: 0.62,
	},
	{ path: scrub([400, 20, 500, 170], 34, 10), width: 70, from: 0.38, to: 0.5 },
	{ path: scrub([350, 180, 552, 330], 40, 14), width: 84, from: 0.44, to: 0.6 },
	{ path: scrub([310, 360, 600, 470], 36, 16), width: 88, from: 0.54, to: 0.7 },
	{
		path: scrubUpright([262, 500, 700, 850], 52, 16),
		width: 100,
		from: 0.6,
		to: 0.94,
	},
	{ path: "M-20 884L920 878", width: 84, from: 0.86, to: 1 },
];
