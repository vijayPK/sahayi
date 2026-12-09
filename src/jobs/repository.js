import { pool, withTransaction } from '../db.js';

export function createJobsRepository(database = pool) {
  return {
    query(sql, values) {
      return database.query(sql, values);
    },
    transaction(callback) {
      return withTransaction(callback, database);
    }
  };
}
