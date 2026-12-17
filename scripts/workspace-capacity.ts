import { z } from "zod";
import {
	isWorkspaceBinding,
	type WorkspaceBinding,
} from "../src/db/bindings.ts";

export const accountId = z
	.string()
	.regex(/^[a-f0-9]{32}$/i)
	.brand<"AccountId">();
export type AccountId = z.infer<typeof accountId>;

export const databaseId = z
	.uuid()
	.toLowerCase()
	.refine(
		(id) => !id.startsWith("00000000-0000-"),
		"Use the UUID returned by Cloudflare.",
	)
	.brand<"DatabaseId">();
export type DatabaseId = z.infer<typeof databaseId>;

export const binding = z.string().refine(isWorkspaceBinding);
export const registration = z.object({
	binding,
	database_id: databaseId,
	deployed: z.union([z.literal(0), z.literal(1)]),
});
export type Registration = z.infer<typeof registration>;

export const limits = z.object({
	spares: z.coerce.number().int().positive().max(20).default(2),
	maximum: z.coerce.number().int().positive().max(4000),
});

interface Inventory {
	coreId: DatabaseId;
	databases: Registration[];
	assigned: WorkspaceBinding[];
}

export function checkInventory({ coreId, databases, assigned }: Inventory) {
	if (new Set(assigned).size !== assigned.length)
		throw new Error("Multiple workspaces reference the same D1 binding.");
	const ids = new Set([coreId]);
	const names = new Set<string>();
	for (const row of databases) {
		if (ids.has(row.database_id) || names.has(row.binding)) {
			throw new Error(`Duplicate D1 assignment for ${row.binding}.`);
		}
		ids.add(row.database_id);
		names.add(row.binding);
	}
	for (const name of assigned) {
		if (!names.has(name))
			throw new Error(
				`Missing D1 registration for ${name}. Refusing to replace an assigned database.`,
			);
	}
}

export function planCapacity({
	assigned,
	databases,
	spares,
	maximum,
}: Pick<Inventory, "assigned" | "databases"> & z.infer<typeof limits>) {
	const free = databases.length - assigned.length;
	const shortage = Math.max(0, spares - free);
	const create = Math.min(shortage, Math.max(0, maximum - databases.length));
	const pending = databases
		.filter((db) => !db.deployed)
		.map((db) => db.binding);
	const occupied = new Set<string>(databases.map((db) => db.binding));
	const additions: WorkspaceBinding[] = [];
	for (let index = 1; additions.length < create; index++) {
		const name = `WORKSPACE_DB_${String(index).padStart(3, "0")}`;
		if (!occupied.has(name)) additions.push(binding.parse(name));
	}
	return {
		assigned: assigned.length,
		free,
		pending,
		additions,
		capped: create < shortage,
	};
}

export async function createWorkspaceDatabase({
	accountId,
	token,
	coreId,
	name,
}: {
	accountId: AccountId;
	token: string;
	coreId: DatabaseId;
	name: WorkspaceBinding;
}): Promise<Registration> {
	const databaseName = `townsqr-${coreId.slice(0, 8)}-${name.toLowerCase().replaceAll("_", "-")}`;
	const response = await fetch(
		`https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database`,
		{
			method: "POST",
			headers: {
				Authorization: `Bearer ${token}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({ name: databaseName }),
			signal: AbortSignal.timeout(30000),
		},
	);
	if (!response.ok)
		throw new Error(
			`Cloudflare could not create ${databaseName} (HTTP ${response.status}). Check the account before retrying.`,
		);
	const { result } = z
		.object({
			success: z.literal(true),
			result: z.object({ name: z.literal(databaseName), uuid: databaseId }),
		})
		.parse(await response.json());
	if (result.uuid === coreId)
		throw new Error("Refusing to bind the core database to a workspace.");
	return {
		binding: name,
		database_id: result.uuid,
		deployed: 0,
	};
}
