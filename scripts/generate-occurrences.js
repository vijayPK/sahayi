import { pool } from '../src/db.js';
import { getJobsConfig } from '../src/jobs/config.js';
import { createJobsRepository } from '../src/jobs/repository.js';
import { createJobsService } from '../src/jobs/service.js';

try {
  const service = createJobsService({
    repository: createJobsRepository(pool),
    config: getJobsConfig()
  });
  const result = await service.generateOccurrences();
  console.log(JSON.stringify({ event: 'occurrence_generation_complete', ...result }));
} catch (error) {
  const code = typeof error.code === 'string' ? error.code : 'unknown';
  console.error(JSON.stringify({ event: 'occurrence_generation_failed', code }));
  process.exitCode = 1;
} finally {
  await pool.end();
}
