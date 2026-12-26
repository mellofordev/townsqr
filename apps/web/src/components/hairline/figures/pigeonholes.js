import { HL } from "../kernel.js";

/**
 * Pigeonholes: a rack of nine open cubbies on a plinth, every one bare. Each
 * holds a thin tray; two sit a little out at rest. The tray under the pointer
 * slides out of its cubby, and its neighbours follow less, later, with distance.
 */
const {
	Cam, disposer, facing, fit, mk, pointer, poly, prism, proj, put, register, rings, rrect, solid,
	tdone, tset, tval, tween,
} = HL;

const W = 120, D = 40, H = 96, BASE = 5, WALL = 5, TH = 2.6, STEP = 45;
const CW = (W - 4 * WALL) / 3, CH = (H - 4 * WALL) / 3;
// Tray out at rest, by cubby (row 0 is the top); the brightest is the rest mark.
const REST = [0, 0, 5, 0, 11, 0, 0, 3, 0];
const MARK = 4;

const falloff = (d, r) => (d <= 0 ? 1 : Math.max(0.1, 1 - d / r));

function mount({ stage, svg, read }, value) {
	const bag = disposer();
	let pull = value;
	const C = Cam(45, 0.5, 1.7);
	fit(C, [[-3, -3, 0], [W + 3, D + 30, 0], [W + 3, -3, 0], [-3, D + 30, H + BASE], [W + 3, -3, H + BASE]], 200, 166);
	const P = proj(C), front = facing(C);
	const g = mk("g", {}, svg);
	const at = (pts) => pts.map(([x, y, z]) => P(x, y, z));
	const face = (ring) => ring.map((q) => P(q.u, D, q.v + BASE));

	const [pr, pi] = rings(-3, -3, W + 3, D + 3, 3, 1.2);
	put(solid(g), prism(P, front, pr, pi, 0, BASE));
	const [cr, ci] = rings(0, 0, W, D, 2.4, 1);
	const shell = prism(P, front, cr, ci, BASE, H + BASE);

	const cubbies = [];
	for (let k = 0; k < 9; k++) {
		const col = k % 3, row = Math.floor(k / 3);
		const u0 = WALL + col * (CW + WALL), u1 = u0 + CW;
		const z0 = BASE + WALL + (2 - row) * (CH + WALL), z1 = z0 + CH;
		const b = WALL;
		const inside = mk("g", {}, g);
		mk(
			"path",
			{
				d: poly(
					at([
						[u0, b, z0],
						[u1, b, z0],
						[u1, b, z1],
						[u0, b, z1],
					]),
				),
				class: "lo",
			},
			inside,
		);
		mk(
			"path",
			{
				d: poly(
					at([
						[u0, b, z0],
						[u1, b, z0],
						[u1, D, z0],
						[u0, D, z0],
					]),
				),
				class: "lo",
			},
			inside,
		);
		mk(
			"path",
			{
				d: poly(
					at([
						[u0, b, z0],
						[u0, D, z0],
						[u0, D, z1],
						[u0, b, z1],
					]),
				),
				class: "lo",
			},
			inside,
		);
		cubbies.push({
			k,
			row,
			col,
			u0,
			u1,
			z0,
			z1,
			b,
			back: solid(inside),
			out: tween(REST[k]),
			front: null,
			drawn: NaN,
		});
	}

	const holes = cubbies.map((c) =>
		rrect(c.u0, c.z0 - BASE, c.u1, c.z1 - BASE, 2.5, 3),
	);
	// The shell hides each cubby beyond its opening: the whole silhouette, less the nine holes.
	const shape = shell.sil + holes.map((r) => poly(face(r))).join("");
	mk("path", { d: shape, class: "fo", "fill-rule": "evenodd" }, g);
	mk("path", { d: shell.sil, class: "nf sil" }, g);
	mk("path", { d: shell.crease, class: "nf lo" }, g);
	for (const r of holes) mk("path", { d: poly(face(r)), class: "nf" }, g);

	const order = cubbies.slice().sort((a, b) => b.row - a.row || a.col - b.col);
	for (const c of order) c.front = solid(mk("g", {}, g));

	/** The tray of cubby c, out by s: the part inside the rack, and the part in front of its face. */
	function drawTray(c, s) {
		if (s === c.drawn) return;
		c.drawn = s;
		const x0 = c.u0 + 2, x1 = c.u1 - 2, y0 = c.b + 2 + s, y1 = D + s;
		const [ir, ii] = rings(x0, y0, x1, Math.min(D, y1), 1.2, 0.6);
		put(c.back, prism(P, front, ir, ii, c.z0, c.z0 + TH));
		if (s > 0.5) {
			const [or, oi] = rings(x0, Math.max(D, y0), x1, y1, 1.2, 0.6);
			put(c.front, prism(P, front, or, oi, c.z0, c.z0 + TH));
		} else put(c.front, { sil: "", crease: "" });
	}

	const B = register(stage, (_dt, now) => {
		let moving = false;
		for (const c of cubbies) {
			drawTray(c, tval(c.out, now));
			if (!tdone(c.out, now)) moving = true;
		}
		return moving;
	});
	bag.add(B.unregister);

	const centres = cubbies.map((c) =>
		P((c.u0 + c.u1) / 2, D, (c.z0 + c.z1) / 2),
	);
	function hit([x, y]) {
		let best = -1,
			bestD = 24;
		centres.forEach(([sx, sy], k) => {
			const d = Math.hypot(sx - x, sy - y);
			if (d < bestD) {
				best = k;
				bestD = d;
			}
		});
		return best;
	}

	let act = -1;
	const mark = (k) => {
		for (const c of cubbies) {
			c.back.sil.classList.toggle("hi", c.k === k);
			c.front.sil.classList.toggle("hi", c.k === k);
		}
	};
	function choose(a) {
		if (a === act) return;
		const now = performance.now(), from = cubbies[a < 0 ? act : a];
		act = a;
		for (const c of cubbies) {
			const d = from ? Math.hypot(c.col - from.col, c.row - from.row) : 0;
			tset(c.out, a < 0 ? REST[c.k] : pull * falloff(d, 2.2), now, d * STEP);
		}
		mark(a < 0 ? MARK : a);
		read.textContent =
			a < 0 ? "rest" : `hole ${cubbies[a].row + 1}·${cubbies[a].col + 1} · 0`;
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
	name: "pigeonholes",
	means:
		"A rack of bare cubbies: the tray under the pointer slides out empty, and its neighbours follow.",
	rules: [1, 2, 5, 6],
	range: [10, 18, 26],
	tour: [[192, 144], [238, 212], null],
	mount,
};
