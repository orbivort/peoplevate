import { defineConfig, env } from 'prisma/config';
// Load the single repository-root `.env` before resolving DATABASE_URL. Prisma
// v7 does not load environment variables automatically, so the CLI (migrate,
// db push, generate, seed) relies on this side-effect import.
import './src/config/load-env.js';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  datasource: {
    url: env('DATABASE_URL'),
  },
  migrations: {
    seed: 'tsx prisma/seed.ts',
  },
});
