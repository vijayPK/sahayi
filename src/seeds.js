export const initialJobCategories = Object.freeze([
  { slug: 'plumber', name: 'Plumber' },
  { slug: 'electrician', name: 'Electrician' },
  { slug: 'cleaner', name: 'Cleaner' },
  { slug: 'carpenter', name: 'Carpenter' },
  { slug: 'painter', name: 'Painter' },
  { slug: 'gardener', name: 'Gardener' },
  { slug: 'ac-technician', name: 'AC Technician' },
  { slug: 'other', name: 'Other' }
]);

export async function seedJobCategories(database) {
  for (const category of initialJobCategories) {
    await database.query(
      `INSERT INTO job_categories (slug, name)
       VALUES ($1, $2)
       ON CONFLICT (slug) DO NOTHING`,
      [category.slug, category.name]
    );
  }
}
