#!/usr/bin/env node
/**
 * Loads a dump made by scripts/db-export.mjs into the database in DATABASE_URL / DIRECT_URL.
 * Meant for a dev database: run `pnpm exec prisma migrate deploy` on it first so the schema matches.
 *
 *   node --env-file=.env.development scripts/db-import.mjs exports/tournler-....json --yes [--truncate]
 *
 *   --truncate  empty every table in the dump before loading it (otherwise rows are appended, and a
 *               duplicate primary key aborts the whole import — it runs in one transaction).
 *   --yes       required; confirms you pointed DATABASE_URL at the database you mean to overwrite.
 *
 * The schema uses relationMode = "prisma" (no real foreign keys), so tables load in any order.
 * Afterwards every serial id sequence is moved past the highest imported id.
 *
 * Note: Cs2Server / ServerHost secrets are encrypted with SERVER_SECRETS_KEY. They only decrypt on a
 * database whose app uses the same key.
 */
import { readFileSync } from 'node:fs';
import { PrismaClient } from '@prisma/client';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const truncate = args.includes('--truncate');

if (!file || !args.includes('--yes')) {
	console.error('Usage: node --env-file=<env> scripts/db-import.mjs <dump.json> --yes [--truncate]');
	process.exit(1);
}

const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!url) {
	console.error('DATABASE_URL / DIRECT_URL is not set.');
	process.exit(1);
}

const dump = JSON.parse(readFileSync(file, 'utf8'));
const db = new PrismaClient({ datasources: { db: { url } } });
const host = new URL(url).host;
console.log(`Importing ${file} (exported ${dump.exportedAt}) into ${host}${truncate ? ' — truncating first' : ''}`);

try {
	const applied = (await db.$queryRawUnsafe(`SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL`)).map((m) => m.migration_name);
	const missing = (dump.migrations ?? []).filter((m) => !applied.includes(m));
	if (missing.length > 0) {
		console.error(`Target is missing migrations the dump was taken on:\n  ${missing.join('\n  ')}\nRun \`pnpm exec prisma migrate deploy\` against it first.`);
		process.exit(1);
	}

	const existing = new Set((await db.$queryRawUnsafe(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`)).map((t) => t.table_name));
	const names = Object.keys(dump.tables).filter((name) => {
		if (existing.has(name)) return true;
		console.warn(`skip ${name}: no such table on the target`);
		return false;
	});

	await db.$transaction(
		async (tx) => {
			if (truncate && names.length > 0) await tx.$executeRawUnsafe(`TRUNCATE ${names.map((n) => `"${n}"`).join(', ')} RESTART IDENTITY`);
			for (const name of names) {
				const rows = dump.tables[name];
				if (rows.length === 0) continue;
				// Only insert columns that exist on both sides: columns added by later migrations then get their
				// DEFAULT (a NOT NULL column would reject the NULL that SELECT * would give), and columns
				// dropped since are ignored.
				const cols = await tx.$queryRawUnsafe(`SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1`, name);
				const present = new Set(rows.flatMap((r) => Object.keys(r)));
				const list = cols
					.map((c) => c.column_name)
					.filter((c) => present.has(c))
					.map((c) => `"${c}"`)
					.join(', ');
				await tx.$executeRawUnsafe(`INSERT INTO "${name}" (${list}) SELECT ${list} FROM jsonb_populate_recordset(NULL::"${name}", $1::jsonb)`, JSON.stringify(rows));
				console.log(`${name.padEnd(28)} ${String(rows.length).padStart(6)} rows`);
			}

			// Serial ids: move each sequence past the imported max so new rows don't collide.
			const sequences = await tx.$queryRawUnsafe(
				`SELECT table_name, column_name, pg_get_serial_sequence(format('%I', table_name), column_name) AS seq
				 FROM information_schema.columns WHERE table_schema = 'public' AND column_default LIKE 'nextval(%'`,
			);
			for (const { table_name: t, column_name: c, seq } of sequences) {
				if (!seq || !names.includes(t)) continue;
				await tx.$executeRawUnsafe(`SELECT setval('${seq}', COALESCE((SELECT MAX("${c}") FROM "${t}"), 0) + 1, false)`);
			}
		},
		{ timeout: 120_000, maxWait: 20_000 },
	);
	console.log('\nImport complete.');
} finally {
	await db.$disconnect();
}
