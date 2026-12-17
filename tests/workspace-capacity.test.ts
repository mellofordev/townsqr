import { expect, test } from "vitest";
import {
	binding,
	checkInventory,
	databaseId,
	limits,
	planCapacity,
	registration,
} from "../scripts/workspace-capacity.ts";

const coreId = databaseId.parse(crypto.randomUUID());
const first = registration.parse({
	binding: "WORKSPACE_DB_001",
	database_id: crypto.randomUUID(),
	deployed: 1,
});
const third = registration.parse({
	binding: "WORKSPACE_DB_003",
	database_id: crypto.randomUUID(),
	deployed: 0,
});

test("provisioning requires a ceiling and rejects dummy IDs and malformed bindings", () => {
	expect(limits.safeParse({}).success).toBe(false);
	expect(limits.safeParse({ maximum: 4001 }).success).toBe(false);
	expect(
		databaseId.safeParse("00000000-0000-4000-8000-000000000001").success,
	).toBe(false);
	for (const key of ["CORE_DB", "WORKSPACE_DB_", "WORKSPACE_DB_001;"])
		expect(binding.safeParse(key).success).toBe(false);
});

test("the job fills only the shortage and keeps pending registrations for retry", () => {
	const settings = limits.parse({ maximum: "9" });
	expect(
		planCapacity({ databases: [], assigned: [], ...settings }).additions,
	).toEqual(["WORKSPACE_DB_001", "WORKSPACE_DB_002"]);
	const plan = planCapacity({
		databases: [first, third],
		assigned: [first.binding],
		...settings,
	});
	expect(plan.additions).toEqual(["WORKSPACE_DB_002"]);
	expect(plan.pending).toEqual([third.binding]);
	expect(plan.capped).toBe(false);
});

test("a single-workspace host can stop at one database without releasing assignments", () => {
	const databases = [first];
	expect(
		planCapacity({ databases, assigned: [], spares: 1, maximum: 1 }),
	).toMatchObject({ additions: [], pending: [], capped: false });
	expect(
		planCapacity({
			databases,
			assigned: [first.binding],
			spares: 1,
			maximum: 1,
		}),
	).toMatchObject({ additions: [], pending: [], free: 0, capped: true });
});

test("a broken registry cannot cause an assigned database to be replaced", () => {
	const assigned = [first.binding];
	expect(() =>
		checkInventory({ coreId, databases: [first, third], assigned }),
	).not.toThrow();
	expect(() =>
		checkInventory({ coreId, databases: [third], assigned }),
	).toThrow(/Missing/);
	expect(() =>
		checkInventory({ coreId: first.database_id, databases: [first], assigned }),
	).toThrow(/Duplicate/);
	expect(() =>
		checkInventory({
			coreId,
			databases: [first, { ...third, database_id: first.database_id }],
			assigned,
		}),
	).toThrow(/Duplicate/);
	expect(() =>
		checkInventory({
			coreId,
			databases: [first],
			assigned: [first.binding, first.binding],
		}),
	).toThrow(/Multiple/);
});
