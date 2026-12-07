/**
 * Backend test setup.
 *
 * The single repository-root `.env` is loaded by `src/config/load-env.ts` (the
 * import below runs it as a side effect), so it can carry production-oriented
 * values. The assignments below deliberately override the test-sensitive ones
 * (hashing cost, password policy, test database) so the suite stays fast and
 * hermetic no matter what a developer has in `.env`. Secrets keep `??=`
 * fallbacks.
 */
import { useTestDatabase } from '../config/load-env.js';

process.env.NODE_ENV = 'test';

// The env file also defines the development DATABASE_URL; point this suite at
// TEST_DATABASE_URL instead. An explicit INTEGRATION_DATABASE_URL still wins.
useTestDatabase();

process.env.DATABASE_URL ??=
  'postgresql://peoplevate:peoplevate@localhost:5432/peoplevate_test?schema=public';
process.env.JWT_SECRET ??= 'test-secret-that-is-at-least-32-characters-long!';
process.env.FIELD_ENCRYPTION_KEY ??=
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

// Keep argon2 memory/time costs low so password tests run fast in CI.
process.env.ARGON2_MEMORY_COST = '2048';
process.env.ARGON2_TIME_COST = '1';
process.env.ARGON2_PARALLELISM = '1';
process.env.PASSWORD_MIN_LENGTH = '8';
