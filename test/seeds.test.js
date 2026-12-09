import test from 'node:test';
import assert from 'node:assert/strict';
import { initialJobCategories, seedJobCategories } from '../src/seeds.js';

test('category seed is idempotent and preserves existing categories', async () => {
  const categories = new Map();
  const database = {
    async query(sql, values) {
      assert.match(sql, /ON CONFLICT \(slug\) DO NOTHING/);
      if (!categories.has(values[0])) categories.set(values[0], values[1]);
    }
  };

  await seedJobCategories(database);
  await seedJobCategories(database);

  assert.equal(categories.size, 8);
  assert.equal(categories.get('plumber'), 'Plumber');
  assert.equal(categories.get('ac-technician'), 'AC Technician');
  assert.deepEqual(
    [...categories.keys()],
    initialJobCategories.map(({ slug }) => slug)
  );
});
