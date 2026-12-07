/**
 * Backward-compatible side-effect module for the Prisma seed.
 *
 * The single repository-root `.env` is loaded by `src/config/load-env.ts`;
 * this file keeps the seed's `./load-env.js` import path working.
 */
import '../src/config/load-env.js';
