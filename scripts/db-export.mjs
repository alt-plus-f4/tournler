#!/usr/bin/env node
/**
 * Dumps every table in the `public` schema to one JSON file, so the data can be loaded into another
 * database with scripts/db-import.mjs (same migrations applied on both sides).
 *
 *   node --env-file=.env scripts/db-export.mjs [out-file]
 *
 * Default out-file: exports/tournler-<timestamp>.json (exports/ is gitignored — the dump holds user
 * emails and encrypted server secrets, never commit it).
 *
 * Each table is read with `jsonb_agg(row)`, so Postgres itself serializes every column (enums,
 * arrays, uuids, timestamps, json) and db-import.mjs can hand the rows straight back through
 * `jsonb_populate_recordset` without per-type handling here.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';

const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!url) {
	console.error('DATABASE_URL / DIRECT_URL is not set. Run with: node --env-file=.env scripts/db-export.mjs');
	process.exit(1);
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const outFile = resolve(process.argv[2] ?? `exports/tournler-${stamp}.json`);
const db = new PrismaClient({ datasources: { db: { url } } });

try {
	const tables = await db.$queryRawUnsafe(
		`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> '_prisma_migrations' ORDER BY table_name`,
	);
	// A database that was never migrated (e.g. built with `prisma db push`) has no history table.
	const [{ has }] = await db.$queryRawUnsafe(`SELECT to_regclass('public._prisma_migrations') IS NOT NULL AS has`);
	const migrations = has ? await db.$queryRawUnsafe(`SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL ORDER BY migration_name`) : [];

	const dump = { exportedAt: new Date().toISOString(), migrations: migrations.map((m) => m.migration_name), tables: {} };
	for (const { table_name: name } of tables) {
		const [{ rows }] = await db.$queryRawUnsafe(`SELECT COALESCE(jsonb_agg(t), '[]'::jsonb) AS rows FROM "${name}" t`);
		dump.tables[name] = rows;
		console.log(`${name.padEnd(28)} ${String(rows.length).padStart(6)} rows`);
	}

	mkdirSync(dirname(outFile), { recursive: true });
	writeFileSync(outFile, JSON.stringify(dump));
	console.log(`\nWrote ${outFile}`);
} finally {
	await db.$disconnect();
}
