import { HL } from "../kernel.js";

/**
 * Pinboard: a cork board on two feet, its push-pins in and nothing pinned.
 * Dashed outlines show where notes would hang. The pin under the pointer pulls
 * out of the cork, and its neighbours follow less, later, with distance.
 */
const {
	Cam, circ, disposer, fit, hull, mk, pointer, poly, prism, proj, put, register, rings, rrect, seg,
	solid, tdone, tset, tval, tween, facing,
} = HL;

const W = 150, T = 8, Z0 = 8, Z1 = 100, HD = 5, PR = 5.6, STEP = 45;
// Pins on the face, [u, height, depth pushed in at rest]; the second is the rest mark.
const PINS = [
	[30, 78, 3],
	[66, 88, 6],
	[108, 70, 4],
	[132, 90, 2.5],
	[46, 42, 4.5],
	[94, 34, 3],
];
// Where notes would hang: [u0, v0, u1, v1] on the face, under three of the pins.
const NOTES = [
	[16, 50, 48, 82],
	[50, 58, 84, 92],
	[78, 22, 112, 50],
];

const falloff = (d, r) => (d <= 0 ? 1 : Math.max(0.12, 1 - d / r));

function mount({ stage, svg, read }, value) {
	const bag = disposer();
	let pull = value;
	const C = Cam(45, 0.5, 1.55);
	fit(C, [[-4, -14, 0], [W + 4, 24, 0], [W + 4, -14, 0], [-4, T + 30, Z1], [W, T + 30, Z1]], 200, 166);
	const P = proj(C), front = facing(C);
	const g = mk("g", {}, svg);

	for (const x of [16, W - 16]) {
		const [r, i] = rings(x - 8, -14, x + 8, 24, 4, 1.2);
		put(solid(g), prism(P, front, r, i, 0, Z0));
	}
	const [br, bi] = rings(0, 0, W, T, 2.4, 1);
	put(solid(g), prism(P, front, br, bi, Z0, Z1));
	const face = (ring, y) => ring.map((q) => P(q.u, y, q.v));
	mk(
		"path",
		{ d: poly(face(rrect(6, Z0 + 6, W - 6, Z1 - 6, 3, 4), T)), class: "nf lo" },
		g,
	);
	for (const [u0, v0, u1, v1] of NOTES)
		mk(
			"path",
			{ d: poly(face(rrect(u0, v0, u1, v1, 1.5, 3), T)), class: "nf dash" },
			g,
		);

	const ring = circ(PR, 14);
	const disc = (u, v, y) => ring.map((q) => P(u + q.u, y, v + q.v));
	const pins = PINS.map(([u, v, depth], i) => {
		const grp = mk("g", {}, g);
		return {
			u,
			v,
			depth,
			needle: mk("path", { class: "nf" }, grp),
			body: mk("path", { class: "fo" }, grp),
			cap: mk("path", { class: "nf lo" }, grp),
			edge: mk("path", { class: i === 1 ? "nf sil hi" : "nf sil" }, grp),
			out: tween(depth),
			drawn: NaN,
		};
	});
	pins.sort((a, b) => a.u - b.u);
	for (const p of pins) g.append(p.needle.parentNode);

	function draw(p, now) {
		const y = T + tval(p.out, now);
		if (y === p.drawn) return;
		p.drawn = y;
		const near = disc(p.u, p.v, y + HD);
		p.needle.setAttribute("d", seg(P(p.u, T, p.v), P(p.u, y, p.v)));
		p.body.setAttribute("d", poly(hull(disc(p.u, p.v, y).concat(near))));
		p.cap.setAttribute("d", poly(near));
		p.edge.setAttribute("d", poly(hull(disc(p.u, p.v, y).concat(near))));
	}

	const B = register(stage, (_dt, now) => {
		let moving = false;
		for (const p of pins) {
			draw(p, now);
			if (!tdone(p.out, now)) moving = true;
		}
		return moving;
	});
	bag.add(B.unregister);

	const rest = PINS.map(([u, v, depth]) => P(u, T + depth + HD / 2, v));
	function hit([x, y]) {
		let best = -1,
			bestD = 26;
		rest.forEach(([sx, sy], i) => {
			const d = Math.hypot(sx - x, sy - y);
			if (d < bestD) {
				best = i;
				bestD = d;
			}
		});
		return best;
	}

	let act = -1;
	function choose(a) {
		if (a === act) return;
		const now = performance.now(), from = PINS[a < 0 ? act : a];
		act = a;
		for (const p of pins) {
			const d = from ? Math.hypot(p.u - from[0], p.v - from[1]) : 0;
			const target = a < 0 ? p.depth : p.depth + pull * falloff(d, 70);
			tset(p.out, target, now, (d / 30) * STEP);
			const index = PINS.findIndex(([u, v]) => u === p.u && v === p.v);
			p.edge.classList.toggle("hi", a < 0 ? index === 1 : index === a);
		}
		read.textContent = a < 0 ? "rest" : `pin ${a + 1} · 0`;
		B.wake();
	}

	bag.add(pointer(stage, { move: (p) => choose(hit(p)), leave: () => choose(-1) }));
	bag.add(() => svg.replaceChildren());
	return {
		set: (v) => { pull = v; },
		destroy: bag.dispose,
	};
}

export default {
	name: "pinboard",
	means:
		"A cork board with its pins in and nothing pinned: the pin under the pointer pulls out, and its neighbours follow.",
	rules: [1, 2, 5, 9],
	range: [10, 18, 26],
	tour: [[186, 102], [220, 188], null],
	mount,
};
