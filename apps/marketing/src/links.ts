const app = "https://app.townsqr.work";
const repository = "https://github.com/mellofordev/townsqr";
const latest = `${repository}/releases/latest/download`;

export const links = {
	login: `${app}/login`,
	signup: `${app}/signup`,
	macAppleSilicon: `${latest}/Townsqr-arm64.dmg`,
	macIntel: `${latest}/Townsqr-x64.dmg`,
	github: repository,
	cloudflareSetup: "/setup/",
	cloudflareDeploy: `https://deploy.workers.cloudflare.com/?url=${encodeURIComponent(repository)}`,
};
