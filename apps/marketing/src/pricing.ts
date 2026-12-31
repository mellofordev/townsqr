export const monthlyPrice = 20;
// Standard US monthly billing, excluding introductory offers and annual discounts.
export const slackPerUser = 8.75;

export function dollars(value: number) {
	return `$${value.toLocaleString("en-US", {
		minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
	})}`;
}

export function estimate(size: number) {
	const workspaceCost = size === 1 ? 0 : monthlyPrice;
	const slackCost = size * slackPerUser;
	return {
		townsqr: workspaceCost === 0 ? "Free" : dollars(workspaceCost),
		slack: dollars(slackCost),
		saving: dollars(slackCost - workspaceCost),
		ratio: workspaceCost / slackCost,
	};
}
