import { HL } from "../kernel.js";

/**
 * Pegboard: a board of holes with seven pegs, slack dashed strings between
 * them and nothing hung on any. The peg under the pointer rises and its strings
 * pull taut; the pegs it is strung to rise less, later.
 */
const {
	Cam, circ, disposer, facing, fit, flatDot, mk, place, pointer, prism, proj, put, register,
	rings, seg, solid, tdone, tset, tval, tween, unproj,
} = HL;

const BW = 150, BD = 112, BT = 6, R = 5.2, STEP = 50;
// Pegs on the board, [x, y, height at rest]; the first is the rest mark.
const PEGS = [[76, 56, 22], [30, 30, 12], [120, 26, 16], [134, 74, 10], [98, 96, 14], [38, 86, 17], [70, 16, 9]];
const LINKS = [[0, 1], [0, 2], [0, 4], [0, 5], [2, 3], [3, 4], [1, 6], [6, 2]];

function mount({ stage, svg, read }, value) {
	const bag = disposer();
	let lift = value;
	const C = Cam(45, 0.5, 1.55);
	fit(C, [[0, 0, 0], [BW, BD, 0], [BW, 0, 0], [0, BD, 0], [76, 56, BT + 22 + 30]], 200, 166);
	const P = proj(C), front = facing(C);
	const g = mk("g", {}, svg);

	const [br, bi] = rings(0, 0, BW, BD, 6, 1.6);
	put(solid(g), prism(P, front, br, bi, 0, BT));
	for (let x = 10; x < BW; x += 13)
		for (let y = 10; y < BD; y += 13) place(flatDot(g, C, 0.7, "dot off"), P(x, y, BT));

	const strings = LINKS.map(() => mk("path", { class: "nf dash" }, g));
	const ring = circ(R, 16), inner = circ(R - 1.1, 16);
	const shift = (r, x, y) => r.map((q) => ({ ...q, u: q.u + x, v: q.v + y }));
	const pegs = PEGS.map(([x, y, h], i) => ({
		i, x, y, h, ring: shift(ring, x, y), inner: shift(inner, x, y), el: null, up: tween(h), drawn: NaN,
	}));
	for (const p of pegs.slice().sort((a, b) => a.x + a.y - (b.x + b.y))) p.el = solid(g);
	const top = (p, now) => BT + tval(p.up, now);

	function draw(now) {
		for (const p of pegs) {
			const z = top(p, now);
			if (z === p.drawn) continue;
			p.drawn = z;
			put(p.el, prism(P, front, p.ring, p.inner, BT, z));
		}
		LINKS.forEach(([a, b], k) => {
			const pa = pegs[a], pb = pegs[b];
			strings[k].setAttribute("d", seg(P(pa.x, pa.y, top(pa, now) - 2), P(pb.x, pb.y, top(pb, now) - 2)));
		});
	}

	const B = register(stage, (_dt, now) => {
		draw(now);
		return pegs.some((p) => !tdone(p.up, now));
	});
	bag.add(B.unregister);

	// The pointer is read on the board's top, which never moves; the nearest peg within reach answers.
	function hit(point) {
		const [x, y] = unproj(C, point[0], point[1], BT);
		let best = -1, bestD = 16;
		pegs.forEach((p) => {
			const d = Math.hypot(p.x - x, p.y - y);
			if (d < bestD) { best = p.i; bestD = d; }
		});
		return best;
	}

	let act = -1;
	function choose(a) {
		if (a === act) return;
		const now = performance.now();
		act = a;
		const linked = new Set(LINKS.filter((l) => l.includes(a)).flat());
		for (const p of pegs) {
			const on = p.i === a, near = linked.has(p.i) && !on;
			tset(p.up, p.h + (on ? lift : 0) + (near ? lift * 0.35 : 0), now, near ? STEP : 0);
			p.el.sil.classList.toggle("hi", a < 0 ? p.i === 0 : on);
		}
		LINKS.forEach((l, k) => {
			strings[k].setAttribute("class", l.includes(a) ? "nf" : "nf dash");
		});
		read.textContent = a < 0 ? "rest" : `peg ${a + 1} · 0`;
		B.wake();
	}

	draw(performance.now());
	pegs[0].el.sil.classList.add("hi");
	bag.add(pointer(stage, { move: (p) => choose(hit(p)), leave: () => choose(-1) }));
	bag.add(() => svg.replaceChildren());
	return {
		set: (v) => { lift = v; },
		destroy: bag.dispose,
	};
}

export default {
	name: "pegboard",
	means: "A pegboard with slack strings and nothing hung: the peg under the pointer rises and pulls its strings taut.",
	rules: [1, 2, 4, 6],
	range: [12, 20, 30],
	tour: [[201, 158], [282, 166], null],
	mount,
};
