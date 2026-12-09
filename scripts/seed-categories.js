import { withTransaction, pool } from '../src/db.js';
import { seedJobCategories } from '../src/seeds.js';

try {
  await withTransaction((client) => seedJobCategories(client));
  console.log('Initial job categories are present');
} catch (error) {
  const code = typeof error.code === 'string' ? ` (database error code: ${error.code})` : '';
  console.error(`Category seed failed${code}`);
  process.exitCode = 1;
} finally {
  try {
    await pool.end();
  } catch (error) {
    const code = typeof error.code === 'string' ? ` (database error code: ${error.code})` : '';
    console.error(`PostgreSQL pool shutdown failed${code}`);
    process.exitCode = 1;
  }
}
