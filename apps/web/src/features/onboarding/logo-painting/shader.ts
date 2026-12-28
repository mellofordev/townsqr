export const vertex = `#version 300 es
layout(location = 0) in vec2 corner;
out vec2 uv;
void main() {
	uv = vec2(corner.x, -corner.y) * 0.5 + 0.5;
	gl_Position = vec4(corner, 0.0, 1.0);
}`;

export const fragment = `#version 300 es
precision highp float;

uniform sampler2D drawing, building, painting, strokes;
uniform vec3 ink;
uniform float built;
uniform vec2 settled; // drawing complete, painting complete
in vec2 uv;
out vec4 colour;

const vec2 BRICK = vec2(54.0, 21.0);

float hash(vec2 p) {
	vec3 q = fract(vec3(p.xyx) * 0.1031);
	q += dot(q, q.yzx + 33.33);
	return fract((q.x + q.y) * q.z);
}

float noise(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(
		mix(hash(i), hash(i + vec2(1, 0)), f.x),
		mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

vec2 course(vec2 p) {
	float row = floor(p.y / BRICK.y);
	return vec2(floor((p.x + mod(row, 2.0) * BRICK.x * 0.5) / BRICK.x), row);
}

float laid(vec2 cell) {
	float height = 1.0 - cell.y * BRICK.y / 900.0;
	return clamp((built * 1.16 - height * 0.92 - hash(cell) * 0.1) / 0.13, 0.0, 1.0);
}

vec4 construct(vec4 base, vec2 p) {
	float done = laid(course(p));
	base = mix(base, texture(building, uv), smoothstep(0.75, 1.0, done));
	for (int below = 0; below < 4; below++) {
		vec2 cell = course(p + vec2(0.0, float(below) * BRICK.y));
		float land = laid(cell);
		if (land <= 0.0 || land >= 1.0) continue;
		float fall = (1.0 - land) * (1.0 - land) * 60.0;
		vec2 from = p + vec2(0.0, fall);
		if (course(from) != cell) continue;
		vec4 piece = textureGrad(building, from / 900.0, dFdx(uv), dFdy(uv))
			* smoothstep(0.0, 0.35, land);
		base = piece + base * (1.0 - piece.a);
	}
	return base;
}

void main() {
	vec2 p = uv * 900.0;
	vec4 worked = texture(strokes, uv);

	float pencilled = smoothstep(0.25, 0.75, worked.r + (noise(p / 7.0) - 0.5) * 0.35);
	vec4 paint = vec4(ink, 1.0) * pow(texture(drawing, uv).a, 0.75) * max(pencilled, settled.x);
	paint = construct(paint, p);

	float bristle = noise(vec2(p.x / 70.0 + p.y / 9.0, p.y / 60.0 - p.x / 9.0)) * 0.55
		+ noise(p / 5.0) * 0.45;
	float wet = worked.g + (bristle - 0.5) * 0.95;
	float covered = max(smoothstep(0.42, 0.56, wet), settled.y);
	float ridge = smoothstep(0.42, 0.52, wet) * smoothstep(0.72, 0.56, wet) * (1.0 - settled.y);
	vec4 finished = texture(painting, uv);
	finished.rgb *= 1.0 + ridge * 0.16;
	colour = mix(paint, finished, covered);
}`;
