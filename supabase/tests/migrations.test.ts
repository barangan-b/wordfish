import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'vitest';
import { loadSchema } from '../local/database.ts';

const FOLDER = new URL('../migrations/', import.meta.url);
const FINGERPRINT = readFileSync(new URL('../fingerprint.sql', import.meta.url), 'utf8');

/** Everything the rules consist of, after running these files on an empty database. */
async function fingerprintOf(paths: string[]): Promise<unknown[]> {
  const sql = new PGlite();
  await loadSchema(sql, paths);
  const { rows } = await sql.query(FINGERPRINT);
  await sql.close();
  return rows;
}

test.skipIf(!existsSync(FOLDER))(
  'the migrations add up to the rules in duels.sql',
  async () => {
    const migrations = readdirSync(FOLDER).sort();
    const [built, meant] = await Promise.all([
      fingerprintOf(migrations.map((file) => `migrations/${file}`)),
      fingerprintOf(['schemas/duels.sql']),
    ]);
    expect(meant.length).toBeGreaterThan(80);
    expect(built).toEqual(meant);
  },
  30_000,
);
