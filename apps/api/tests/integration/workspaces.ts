import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type {
	DurableObjectNamespace,
	DurableObjectState,
} from "@cloudflare/workers-types";
import type { Miniflare } from "miniflare";
import type { AppEnv } from "#/core/env.ts";
import { decode, encode } from "./wire.ts";

type Row = Record<string, unknown>;
type Exec = (query: string, params: unknown[]) => Promise<Row[]>;

// Durable Object SQLite storage on node:sqlite. Sockets and alarms need
// workerd, so those tests use the Miniflare namespace below instead.
function memoryState(background: Promise<unknown>[]) {
	let db = new DatabaseSync(":memory:");
	let depth = 0;
	function exec(query: string, ...params: unknown[]) {
		const statement = db.prepare(query);
		const columns = statement.columns().map((column) => column.name);
		let raw: unknown[][] = [];
		if (columns.length) {
			statement.setReturnArrays(true);
			raw = statement.all(
				...(params as SQLInputValue[]),
			) as unknown as unknown[][];
		} else statement.run(...(params as SQLInputValue[]));
		const rows = raw.map((values) =>
			Object.fromEntries(columns.map((name, i) => [name, values[i]])),
		);
		const iterator = rows[Symbol.iterator]();
		return {
			columnNames: columns,
			toArray: () => rows,
			one: () => {
				if (rows.length !== 1) throw new Error("Expected exactly one row");
				return rows[0];
			},
			raw: () => ({
				toArray: () => raw,
				[Symbol.iterator]: () => raw[Symbol.iterator](),
			}),
			next: () => iterator.next(),
			[Symbol.iterator]: () => iterator,
		};
	}
	function transactionSync<T>(run: () => T) {
		const savepoint = `t${depth++}`;
		db.exec(`SAVEPOINT ${savepoint}`);
		try {
			const result = run();
			db.exec(`RELEASE ${savepoint}`);
			return result;
		} catch (error) {
			db.exec(`ROLLBACK TO ${savepoint}`);
			db.exec(`RELEASE ${savepoint}`);
			throw error;
		} finally {
			depth--;
		}
	}
	let alarm: number | null = null;
	const storage = {
		sql: { exec },
		transactionSync,
		getAlarm: async () => alarm,
		setAlarm: async (at: number) => {
			alarm = at;
		},
		deleteAlarm: async () => {
			alarm = null;
		},
		deleteAll: async () => {
			db.close();
			db = new DatabaseSync(":memory:");
		},
	};
	const state = {
		storage,
		waitUntil: (promise: Promise<unknown>) => background.push(promise),
		getWebSockets: () => [],
		setWebSocketAutoResponse: () => {},
		blockConcurrencyWhile: <T>(run: () => Promise<T>) => run(),
	};
	return {
		state: state as unknown as DurableObjectState,
		sql: async (query: string, params: unknown[]) =>
			exec(query, ...params).toArray(),
	};
}

// Each call crosses a structured clone, as it would over Workers RPC.
function rpc<T extends object>(target: T) {
	return new Proxy(target, {
		get(object, key) {
			const value = Reflect.get(object, key, object);
			if (typeof value !== "function") return value;
			return async (...args: unknown[]) =>
				structuredClone(await value.apply(object, structuredClone(args)));
		},
	});
}

export type Workspaces = {
	namespace: DurableObjectNamespace;
	exec(id?: string): Exec;
};

export async function memoryWorkspaces(
	env: AppEnv,
	background: Promise<unknown>[],
): Promise<Workspaces> {
	const { Workspace } = await import("#/engine/object.ts");
	const objects = new Map<
		string,
		{ stub: object; sql: Exec; state: DurableObjectState }
	>();
	function get(name: string) {
		let entry = objects.get(name);
		if (!entry) {
			const { state, sql } = memoryState(background);
			entry = { stub: rpc(new Workspace(state, env)), sql, state };
			objects.set(name, entry);
		}
		return entry;
	}
	return {
		namespace: {
			getByName: (name: string) => get(name).stub,
		} as unknown as DurableObjectNamespace,
		exec(id) {
			const name = id ?? [...objects.keys()][0];
			if (!name) throw new Error("No workspace has been created");
			return get(name).sql;
		},
	};
}

export function miniflareWorkspaces(mf: Miniflare): Workspaces {
	const call = async (name: string, method: string, args: unknown[]) => {
		const response = await mf.dispatchFetch(`https://${name}/rpc/${method}`, {
			method: "POST",
			body: encode(args),
		});
		const result = decode<{ value?: unknown; error?: string }>(
			await response.text(),
		);
		if (response.status !== 200) throw new Error(result.error);
		return result.value;
	};
	let first: string | undefined;
	const stub = (name: string) =>
		new Proxy(
			{},
			{
				get(_, method: string) {
					first ??= name;
					if (method === "fetch")
						return (request: Request) =>
							mf.dispatchFetch(
								request.url.replace("https://workspace/", `https://${name}/`),
								{ headers: Object.fromEntries(request.headers) },
							);
					return (...args: unknown[]) => call(name, method, args);
				},
			},
		);
	return {
		namespace: {
			getByName: stub,
		} as unknown as DurableObjectNamespace,
		exec(id) {
			const name = id ?? first;
			if (!name) throw new Error("No workspace has been created");
			return (query, params) =>
				call(name, "sql", [query, params]) as Promise<Row[]>;
		},
	};
}

// The parts of the D1 statement API the tests use, for a workspace's own tables.
export function tenantDatabase(exec: Exec) {
	return {
		prepare(query: string) {
			const bound = (params: unknown[]) => ({
				bind: (...more: unknown[]) => bound([...params, ...more]),
				run: async () => {
					await exec(query, params);
					return { success: true };
				},
				all: async <T = Row>() => ({
					results: (await exec(query, params)) as T[],
				}),
				first: async <T = unknown>(column?: string) => {
					const [row] = await exec(query, params);
					if (!row) return null;
					return (column ? row[column] : row) as T;
				},
			});
			return bound([]);
		},
	};
}
