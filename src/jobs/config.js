function positiveInteger(value, name, fallback, maximum) {
  const parsed = Number(value || fallback);
  if (!Number.isSafeInteger(parsed) || parsed <= 0 || parsed > maximum) {
    throw new Error(`${name} must be a positive integer no greater than ${maximum}`);
  }
  return parsed;
}

export function getJobsConfig(env = process.env) {
  return {
    maxEmployees: positiveInteger(env.JOB_MAX_EMPLOYEES, 'JOB_MAX_EMPLOYEES', 100, 1000),
    occurrenceHorizonDays: positiveInteger(
      env.OCCURRENCE_GENERATION_HORIZON_DAYS,
      'OCCURRENCE_GENERATION_HORIZON_DAYS',
      90,
      365
    ),
    generationBatchSize: positiveInteger(
      env.OCCURRENCE_GENERATION_BATCH_SIZE,
      'OCCURRENCE_GENERATION_BATCH_SIZE',
      100,
      1000
    )
  };
}
