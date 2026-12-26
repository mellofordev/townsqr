import { HL } from "../kernel.js";

/**
 * Mailbox: a box on a post, its flag down and its door ajar. As the pointer
 * comes near, the door swings down on its hinge to show a bare floor and the
 * flag rises, each on a spring; the nearer the pointer, the further they go.
 */
const {
	Cam, circ, clamp, disposer, facing, fillet, fit, mk, pointer, poly, prism, proj, put, rad,
	register, rings, rrect, solid, spring, stepS,
} = HL;

const BW = 40, BL = 82, BH = 46, POST = 58, T = 2.2, REACH = 150;
const DOOR0 = 10, FLAG_Y = BL - 20, FLAG_Z = POST + BH * 0.42;
// The flag in its own plane: an arm along s, a plate at its end, rounded.
const FLAG = fillet([[0, -1.6], [30, -1.6], [30, 11], [20, 11], [20, 1.6], [0, 1.6]], [1, 2, 2, 1, 1, 1]);

function mount({ stage, svg, read }, value) {
	const bag = disposer();
	let swing = value;
	const C = Cam(45, 0.5, 2.05);
	const top = POST + BH;
	fit(C, [[BW / 2 - 14, BL / 2 - 14, 0], [BW / 2 + 14, BL / 2 + 14, 0], [0, BL + BH, POST], [BW + 4, 0, top], [0, 0, top], [BW, BL, top]], 200, 166);
	const P = proj(C), front = facing(C);
	const g = mk("g", {}, svg);
	const at = (pts) => pts.map(([x, y, z]) => P(x, y, z));

	const base = circ(14, 16), baseIn = circ(12.6, 16);
	const shift = (ring, x, y) => ring.map((q) => ({ ...q, u: q.u + x, v: q.v + y }));
	put(solid(g), prism(P, front, shift(base, BW / 2, BL / 2), shift(baseIn, BW / 2, BL / 2), 0, 3));
	const [pr, pi] = rings(BW / 2 - 4, BL / 2 - 4, BW / 2 + 4, BL / 2 + 4, 2, 0.8);
	put(solid(g), prism(P, front, pr, pi, 3, POST));

	// The inside, painted before the shell, which hides it everywhere but the opening.
	const x0 = 3, x1 = BW - 3, z0 = POST + 3, z1 = top - 3, yb = 3;
	mk("path", { d: poly(at([[x0, yb, z0], [x1, yb, z0], [x1, yb, z1], [x0, yb, z1]])), class: "lo" }, g);
	const floor = mk("path", { d: poly(at([[x0, yb, z0], [x1, yb, z0], [x1, BL, z0], [x0, BL, z0]])), class: "lo" }, g);
	mk("path", { d: poly(at([[x0, yb, z0], [x0, BL, z0], [x0, BL, z1], [x0, yb, z1]])), class: "lo" }, g);
	const [br, bi] = rings(0, 0, BW, BL, 6, 1.4);
	const shell = prism(P, front, br, bi, POST, top);
	const hole = poly(rrect(x0, z0, x1, z1, 3, 4).map((q) => P(q.u, BL, q.v)));
	mk("path", { d: shell.sil + hole, class: "fo", "fill-rule": "evenodd" }, g);
	mk("path", { d: shell.sil, class: "nf sil" }, g);
	mk("path", { d: shell.crease, class: "nf lo" }, g);
	mk("path", { d: hole, class: "nf" }, g);

	const flag = { back: mk("path", { class: "lo" }, g), face: mk("path", { class: "sil" }, g) };
	const door = { a: mk("path", {}, g), b: mk("path", {}, g) };
	const sDoor = spring(DOOR0), sFlag = spring(0);
	let drawn = "";

	function draw() {
		const th = rad(sDoor.x), ph = rad(sFlag.x), key = `${sDoor.x.toFixed(2)},${sFlag.x.toFixed(2)}`;
		if (key === drawn) return;
		drawn = key;
		const s = Math.sin(th), c = Math.cos(th), h = z1 - z0;
		const outer = rrect(x0, 0, x1, h, 3, 4);
		const face = poly(outer.map((q) => P(q.u, BL + q.v * s, z0 + q.v * c)));
		const back = poly(outer.map((q) => P(q.u, BL + q.v * s - T * c, z0 + q.v * c + T * s)));
		// Past halfway down, the inside of the door is the side that shows.
		const [under, over] = sDoor.x < 55 ? [back, face] : [face, back];
		door.a.setAttribute("d", under);
		door.b.setAttribute("d", over);
		const dy = -Math.cos(ph), dz = Math.sin(ph);
		const plane = (x) => poly(FLAG.map(([u, w]) => P(x, FLAG_Y + u * dy + w * dz, FLAG_Z + u * dz - w * dy)));
		flag.back.setAttribute("d", plane(BW + 2.6));
		flag.face.setAttribute("d", plane(BW + 1));
	}

	let open = 0;
	function mark() {
		door.a.setAttribute("class", "lo");
		door.b.setAttribute("class", open < 0.5 ? "sil hi" : "sil");
		floor.setAttribute("class", open < 0.5 ? "lo" : "hi");
	}

	const B = register(stage, (dt) => {
		const a = stepS(sDoor, dt), b = stepS(sFlag, dt);
		draw();
		return a || b;
	});
	bag.add(B.unregister);

	const centre = P(BW / 2, BL / 2, POST + BH / 2);
	function near(p) {
		open = p ? clamp(1 - Math.hypot(p[0] - centre[0], p[1] - centre[1]) / REACH, 0, 1) : 0;
		sDoor.t = DOOR0 + open * (swing - DOOR0);
		sFlag.t = open * 90;
		read.textContent = open > 0.15 ? "box · 0" : "rest";
		mark();
		B.wake();
	}
	mark();
	draw();

	bag.add(pointer(stage, { move: near, leave: () => near(null) }));
	bag.add(() => svg.replaceChildren());
	return {
		set: (v) => { swing = v; sDoor.t = DOOR0 + open * (swing - DOOR0); B.wake(); },
		destroy: bag.dispose,
	};
}

export default {
	name: "mailbox",
	means: "A mailbox with its flag down: as the pointer comes near, the door swings open on a bare floor and the flag rises.",
	rules: [1, 3, 5, 8],
	range: [70, 95, 115],
	tour: [[230, 126], [150, 190], null],
	mount,
};
