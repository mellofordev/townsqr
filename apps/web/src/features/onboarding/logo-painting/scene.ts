import { fragment, vertex } from "./shader.ts";
import { brush, pencil, type Stroke } from "./strokes.ts";

export type Stages = {
	drawing: HTMLImageElement;
	building: HTMLImageElement;
	painting: HTMLImageElement;
};

const tile = 900;
const maskSize = 450;

function clamp(value: number) {
	return Math.min(1, Math.max(0, value));
}

function progress(time: number, from: number, to: number) {
	return clamp((time - from) / (to - from));
}

function ease(x: number) {
	return x * x * (3 - 2 * x);
}

function createStrokes() {
	const canvas = document.createElement("canvas");
	canvas.width = maskSize;
	canvas.height = maskSize;
	const context = canvas.getContext("2d");
	if (!context) return null;
	const measure = (strokes: Stroke[]) =>
		strokes.map((stroke) => {
			const element = document.createElementNS(
				"http://www.w3.org/2000/svg",
				"path",
			);
			element.setAttribute("d", stroke.path);
			return {
				...stroke,
				shape: new Path2D(stroke.path),
				length: element.getTotalLength(),
			};
		});
	const layers = [
		{ strokes: measure(pencil), colour: "255 0 0" },
		{ strokes: measure(brush), colour: "0 255 0" },
	];
	return {
		canvas,
		resolve(colour: string) {
			context.fillStyle = colour;
			context.fillRect(0, 0, 1, 1);
			const [red = 0, green = 0, blue = 0] = context.getImageData(
				0,
				0,
				1,
				1,
			).data;
			return [red / 255, green / 255, blue / 255];
		},
		draw(amounts: [pencil: number, brush: number]) {
			context.setTransform(1, 0, 0, 1, 0, 0);
			context.globalCompositeOperation = "source-over";
			context.fillStyle = "#000";
			context.fillRect(0, 0, maskSize, maskSize);
			context.globalCompositeOperation = "lighter";
			context.scale(maskSize / tile, maskSize / tile);
			context.lineCap = "round";
			context.lineJoin = "round";
			for (const [i, { strokes, colour }] of layers.entries())
				for (const { shape, length, width, from, to } of strokes) {
					const drawn = ease(progress(amounts[i] ?? 0, from, to));
					if (!drawn) continue;
					context.setLineDash([length * drawn, length * 2]);
					for (const [spread, strength] of [
						[1, 0.35],
						[0.78, 0.35],
						[0.55, 0.4],
					] as const) {
						context.strokeStyle = `rgb(${colour} / ${strength})`;
						context.lineWidth = width * spread;
						context.stroke(shape);
					}
				}
		},
	};
}

function compile(gl: WebGL2RenderingContext) {
	const program = gl.createProgram();
	for (const [type, source] of [
		[gl.VERTEX_SHADER, vertex],
		[gl.FRAGMENT_SHADER, fragment],
	] as const) {
		const shader = gl.createShader(type);
		if (!shader) return null;
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		gl.attachShader(program, shader);
	}
	gl.linkProgram(program);
	return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
}

function upload(
	gl: WebGL2RenderingContext,
	unit: number,
	source: TexImageSource,
) {
	gl.activeTexture(gl.TEXTURE0 + unit);
	gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
	gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
	gl.generateMipmap(gl.TEXTURE_2D);
	gl.texParameteri(
		gl.TEXTURE_2D,
		gl.TEXTURE_MIN_FILTER,
		gl.LINEAR_MIPMAP_LINEAR,
	);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}

export function createLogoPainting(canvas: HTMLCanvasElement, stages: Stages) {
	const gl = canvas.getContext("webgl2");
	const program = gl && compile(gl);
	const strokes = createStrokes();
	if (!gl || !program || !strokes) return null;
	const size = Math.round(
		canvas.offsetWidth * Math.min(window.devicePixelRatio, 2),
	);
	canvas.width = size;
	canvas.height = size;
	gl.viewport(0, 0, size, size);
	// biome-ignore lint/correctness/useHookAtTopLevel: a WebGL call, not a hook
	gl.useProgram(program);
	gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
	gl.bufferData(
		gl.ARRAY_BUFFER,
		new Float32Array([-1, -1, 3, -1, -1, 3]),
		gl.STATIC_DRAW,
	);
	gl.enableVertexAttribArray(0);
	gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
	gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
	const at = (name: string) => gl.getUniformLocation(program, name);
	const sources = { ...stages, strokes: strokes.canvas };
	for (const [unit, name] of (
		["drawing", "building", "painting", "strokes"] as const
	).entries()) {
		upload(gl, unit, sources[name]);
		gl.uniform1i(at(name), unit);
	}
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
	gl.uniform3fv(at("ink"), strokes.resolve(getComputedStyle(canvas).color));
	const built = at("built");
	const settled = at("settled");

	return (time: number) => {
		strokes.draw([progress(time, 0.75, 2.7), progress(time, 4, 5.55)]);
		gl.texImage2D(
			gl.TEXTURE_2D,
			0,
			gl.RGBA,
			gl.RGBA,
			gl.UNSIGNED_BYTE,
			strokes.canvas,
		);
		gl.uniform1f(built, progress(time, 2.7, 4.2));
		gl.uniform2f(
			settled,
			ease(progress(time, 2.5, 2.9)),
			ease(progress(time, 5.4, 5.75)),
		);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	};
}
