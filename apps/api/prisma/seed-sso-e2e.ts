// E2E-only seed for the OIDC / Keycloak suite. Loads the repository-root .env
// before any module that validates process.env (same pattern as seed.ts).
import './load-env.js';

import { UserRole, UserStatus } from '#prisma';
import { prisma } from '../src/config/prisma.js';
import { hashPassword } from '../src/utils/password.js';

/**
 * Local Peoplevate accounts paired with the users of the E2E Keycloak realm
 * (`apps/e2e/keycloak/peoplevate-e2e-realm.json`). Each one covers a distinct
 * account-linking / role-mapping / lifecycle path:
 *
 *   sso.employee  ACTIVE EMPLOYEE, Keycloak group pv-employees (mapped, no change)
 *   sso.manager   ACTIVE EMPLOYEE, Keycloak group pv-managers  → becomes MANAGER
 *   sso.admin     ACTIVE EMPLOYEE, Keycloak group pv-admins    → becomes ADMIN
 *   sso.unmapped  ACTIVE MANAGER,  Keycloak group pv-unmapped  → keeps MANAGER
 *   sso.pending   PENDING_SETUP,   Keycloak group pv-employees → activated on login
 *   sso.disabled  DEACTIVATED,     Keycloak group pv-employees → refused
 *
 * `sso.unknown@example.com` exists only in Keycloak (no local account).
 * Existing demo accounts (employee@example.com, …) also exist in the realm so
 * the suite can prove linking an already-active account by verified email.
 */
const LOCAL_PASSWORD = 'SsoLocal@12345!';

const users: Array<{ email: string; role: UserRole; status?: UserStatus }> = [
  { email: 'sso.employee@example.com', role: UserRole.EMPLOYEE },
  { email: 'sso.manager@example.com', role: UserRole.EMPLOYEE },
  { email: 'sso.admin@example.com', role: UserRole.EMPLOYEE },
  { email: 'sso.unmapped@example.com', role: UserRole.MANAGER },
  { email: 'sso.pending@example.com', role: UserRole.EMPLOYEE, status: UserStatus.PENDING_SETUP },
  { email: 'sso.disabled@example.com', role: UserRole.EMPLOYEE, status: UserStatus.DEACTIVATED },
];

async function main() {
  console.log('Seeding SSO E2E users...');
  const passwordHash = await hashPassword(LOCAL_PASSWORD);

  for (const user of users) {
    const status = user.status ?? UserStatus.ACTIVE;
    // Reset any prior SSO binding and account state so a reused E2E database
    // (E2E_SKIP_DB_RESET=true) starts from the same clean baseline.
    await prisma.user.upsert({
      where: { email: user.email },
      update: {
        password_hash: passwordHash,
        role: user.role,
        status,
        deleted_at: null,
        failed_login_count: 0,
        locked_until: null,
        oidc_issuer: null,
        oidc_subject: null,
        setup_token: null,
        setup_token_expires: null,
      },
      create: {
        email: user.email,
        password_hash: passwordHash,
        role: user.role,
        status,
      },
    });
  }

  console.log(`  SSO E2E users: ${users.length}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
