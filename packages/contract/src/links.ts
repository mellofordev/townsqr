// Every client resolves the same paths: web routes, desktop deep links
// (townsqr://<path>) and mobile universal links.
const part = encodeURIComponent;

export const links = {
	workspace: (workspace: string) => `/${part(workspace)}`,
	channel: (workspace: string, channel: string) =>
		`/${part(workspace)}/channels/${part(channel)}`,
	post: (workspace: string, channel: string, post: string, comment?: string) =>
		`/${part(workspace)}/channels/${part(channel)}/posts/${part(post)}${comment ? `#comment-${part(comment)}` : ""}`,
	directMessages: (workspace: string, member?: string) =>
		`/${part(workspace)}/dm${member ? `/${part(member)}` : ""}`,
	join: (inviteCode: string) => `/join/${part(inviteCode)}`,
};
