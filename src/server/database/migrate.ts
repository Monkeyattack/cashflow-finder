import { readFileSync } from 'fs';
import { join } from 'path';
import { pool } from './index';

/**
 * Simple migration runner - executes schema.sql against the database.
 * Usage: npx ts-node src/server/database/migrate.ts
 */
async function migrate() {
  console.log('Running database migration...');

  const schemaPath = join(__dirname, 'schema.sql');
  const sql = readFileSync(schemaPath, 'utf-8');

  const client = await pool.connect();
  try {
    await client.query(sql);
    console.log('Migration completed successfully.');
  } catch (error) {
    console.error('Migration failed:', error);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

migrate();
