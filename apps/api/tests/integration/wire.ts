// Test transport for RPC calls into a Miniflare-hosted workspace object.
// Dates survive the trip. Everything else is plain JSON.
export function encode(value: unknown) {
	return JSON.stringify(value, function (key, item) {
		const raw = (this as Record<string, unknown>)[key];
		return raw instanceof Date ? { $date: raw.getTime() } : item;
	});
}

export function decode<T>(text: string): T {
	return JSON.parse(text, (_, item) =>
		item && typeof item === "object" && "$date" in item
			? new Date(item.$date)
			: item,
	);
}
