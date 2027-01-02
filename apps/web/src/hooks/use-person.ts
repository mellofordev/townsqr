import { useQuery } from "@tanstack/react-query";
import { workspacePeopleOptions } from "@townsqr/client/workspace";
import type { Person } from "@townsqr/contract/workspace";
import { api } from "#/lib/api.ts";
import { useWorkspace } from "#/store/workspace.ts";

export function usePerson(memberId: string) {
	const workspace = useWorkspace();
	const { user } = workspace;
	const self = memberId === user.memberId;
	const people = useQuery({
		...workspacePeopleOptions(api, workspace),
		enabled: !self,
	});
	const person: Person | undefined = self
		? { ...user, role: workspace.role, status: user.presence.status }
		: people.data?.find((item) => item.memberId === memberId);
	return {
		person,
		self,
		pending: !self && people.isPending,
		failed: people.isError,
	};
}
