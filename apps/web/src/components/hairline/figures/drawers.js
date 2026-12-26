import { HL } from "../kernel.js";

/**
 * Drawers: a cabinet of three drawers on a plinth, the middle one ajar. The
 * pointer's height picks a drawer; it slides out and shows two bare dividers,
 * and the other drawers ease out a little after it.
 */
const {
	Cam, disposer, facing, fit, hull, mk, open, pointer, poly, prism, proj, put, register, ringAt,
	rings, rrect, run, solid, tdone, tset, tval, tween,
} = HL;

const W = 96, D = 70, H = 108, BASE = 5, GAP = 4, PT = 3, STEP = 60;
const DH = (H - 4 * GAP) / 3;
const REST = [0, 8, 0];
const MARK = 1;

const LR = (pts) =>
	pts[0][0] <= pts[pts.length - 1][0] ? pts : pts.slice().reverse();

function mount({ stage, svg, read }, value) {
	const bag = disposer();
	let pull = value;
	const C = Cam(45, 0.5, 1.5);
	fit(C, [[-3, -3, 0], [W + 3, D + 60, 0], [W + 3, -3, 0], [-3, D + 60, H + BASE], [W + 3, -3, H + BASE]], 200, 166);
	const P = proj(C), front = facing(C);
	const g = mk("g", {}, svg);

	const [pr, pi] = rings(-3, -3, W + 3, D + 3, 3, 1.2);
	put(solid(g), prism(P, front, pr, pi, 0, BASE));
	const [cr, ci] = rings(0, 0, W, D, 2.4, 1);
	put(solid(g), prism(P, front, cr, ci, BASE, H + BASE));

	const drawers = [0, 1, 2].map((i) => {
		const z0 = BASE + GAP + (2 - i) * (DH + GAP);
		const grp = mk("g", {}, g);
		return {
			i,
			z0,
			z1: z0 + DH,
			grp,
			box: mk("g", {}, grp),
			panel: solid(grp),
			handle: mk("path", { class: "nf" }, grp),
			out: tween(REST[i]),
			drawn: NaN,
		};
	});
	// Painted bottom to top: a higher drawer pulled out sits over the ones below it.
	for (const d of drawers.slice().reverse()) g.append(d.grp);

	/** The open box behind a drawer front, as far as it shows: far walls, floor, dividers, then the near walls. */
	function box(d, s) {
		d.box.replaceChildren();
		if (s < 1) return;
		const x0 = 6, x1 = W - 6, zb = d.z0 + 3, zt = d.z1 - 7;
		const outer = rrect(x0, D, x1, D + s, 2, 4), inner = rrect(x0 + 2, D + 2, x1 - 2, D + s - 0.5, 1, 4);
		const path = (dd, cls) => mk("path", { d: dd, class: cls }, d.box);
		path(poly(hull(ringAt(P, outer, zb).concat(ringAt(P, outer, zt)))), "sil");
		path(poly(ringAt(P, inner, zt)), "nf");
		path(
			open(
				ringAt(
					P,
					run(inner, (q) => !front(q)),
					zb + 1,
				),
			),
			"nf lo",
		);
		for (const k of [16, 32]) {
			const y = D + s - k;
			if (y < D + 2) continue;
			const [r, ri] = rings(x0 + 2, y, x1 - 2, y + 1.6, 0.6, 0.3);
			put(solid(d.box), prism(P, front, r, ri, zb, zt - 3));
		}
		const iF = LR(ringAt(P, run(inner, front), zt)), oT = LR(ringAt(P, run(outer, front), zt)), oB = LR(ringAt(P, run(outer, front), zb));
		path(
			poly([...iF, oT[oT.length - 1], ...oB.slice().reverse(), oT[0]]),
			"fo",
		);
		path(open(oT), "nf lo");
		path(open(iF), "nf");
		path(open([oT[0], ...oB, oT[oT.length - 1]]), "nf sil");
	}

	function draw(d, s) {
		if (s === d.drawn) return;
		d.drawn = s;
		box(d, s);
		const y = D + s;
		const [r, ri] = rings(3, y, W - 3, y + PT, 1.6, 0.8);
		put(d.panel, prism(P, front, r, ri, d.z0, d.z1));
		const cz = d.z0 + DH * 0.62, grip = rrect(W / 2 - 14, cz - 2.4, W / 2 + 14, cz + 2.4, 2.4, 4);
		const at = (yy) => grip.map((q) => P(q.u, yy, q.v));
		d.handle.setAttribute(
			"d",
			poly(hull(at(y + PT).concat(at(y + PT + 3)))) + poly(at(y + PT + 3)),
		);
	}

	const B = register(stage, (_dt, now) => {
		let moving = false;
		for (const d of drawers) {
			draw(d, tval(d.out, now));
			if (!tdone(d.out, now)) moving = true;
		}
		return moving;
	});
	bag.add(B.unregister);

	// Hit bands: the drawer fronts at rest, by screen height, within the cabinet's width on screen.
	const rows = drawers.map(
		(d) => P(W / 2, D + REST[d.i], (d.z0 + d.z1) / 2)[1],
	);
	const left = P(0, D + 40, BASE)[0], right = P(W, D, BASE)[0];
	function hit([x, y]) {
		if (x < left - 10 || x > right + 10) return -1;
		let best = -1,
			bestD = 40;
		rows.forEach((ry, i) => {
			if (Math.abs(ry - y) < bestD) {
				best = i;
				bestD = Math.abs(ry - y);
			}
		});
		return best;
	}

	let act = -1;
	const mark = (k) => {
		for (const d of drawers) d.handle.classList.toggle("hi", d.i === k);
	};
	function choose(a) {
		if (a === act) return;
		const now = performance.now(), from = a < 0 ? act : a;
		act = a;
		for (const d of drawers) {
			const gap = Math.abs(d.i - from);
			const share = gap ? 0.18 : 1;
			tset(d.out, a < 0 ? REST[d.i] : pull * share, now, gap * STEP);
		}
		mark(a < 0 ? MARK : a);
		read.textContent = a < 0 ? "rest" : `drawer ${a + 1} · 0`;
		B.wake();
	}
	mark(MARK);

	bag.add(pointer(stage, { move: (p) => choose(hit(p)), leave: () => choose(-1) }));
	bag.add(() => svg.replaceChildren());
	return {
		set: (v) => { pull = v; },
		destroy: bag.dispose,
	};
}

export default {
	name: "drawers",
	means:
		"A cabinet of three drawers: the one at the pointer's height slides out, bare but for its dividers.",
	rules: [1, 3, 5, 6],
	range: [28, 40, 52],
	tour: [[193, 94], [193, 184], null],
	mount,
};
