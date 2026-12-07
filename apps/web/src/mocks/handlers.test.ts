import { afterEach, describe, expect, it } from 'vitest';

import { mockConsentRecords } from '@/data/mock-data';
import { resetStore } from './store';

/**
 * Regression coverage for the consent endpoints: without these handlers a
 * mock-mode page request fell through to the real backend, which answered 401
 * and made the client tear down the session.
 */
describe('mock consent handlers', () => {
  afterEach(() => {
    resetStore();
  });

  /** MSW resolves relative handler paths against jsdom's origin. */
  function apiUrl(path: string): string {
    return new URL(path, window.location.origin).toString();
  }

  it('filters consents by data subject email', async () => {
    const email = mockConsentRecords[0]!.dataSubjectEmail;
    const res = await fetch(
      `${apiUrl('/api/consent')}?dataSubjectEmail=${encodeURIComponent(email)}`,
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as { consents: { dataSubjectEmail: string }[] };
    expect(body.consents.length).toBeGreaterThan(0);
    expect(body.consents.every((c) => c.dataSubjectEmail === email)).toBe(true);
  });

  it('records and withdraws a consent', async () => {
    const headers = { 'Content-Type': 'application/json' };
    const created = await fetch(apiUrl('/api/consent'), {
      method: 'POST',
      headers,
      body: JSON.stringify({
        dataSubjectEmail: 'handler-test@example.com',
        processingPurpose: 'employee-data-processing',
        consentText: 'Test consent',
        noticeVersion: 'v1',
        mechanism: 'CHECKBOX',
      }),
    });

    expect(created.status).toBe(201);
    const { consent } = (await created.json()) as {
      consent: { id: string; status: string };
    };
    expect(consent.status).toBe('GIVEN');

    const listed = await fetch(
      `${apiUrl('/api/consent')}?dataSubjectEmail=handler-test%40example.com`,
    );
    const { consents } = (await listed.json()) as { consents: { id: string }[] };
    expect(consents.some((c) => c.id === consent.id)).toBe(true);

    const withdrawn = await fetch(apiUrl('/api/consent/withdraw'), {
      method: 'POST',
      headers,
      body: JSON.stringify({ originalConsentId: consent.id }),
    });

    expect(withdrawn.status).toBe(201);
    const { withdrawal } = (await withdrawn.json()) as {
      withdrawal: { withdrawsConsentId: string };
    };
    expect(withdrawal.withdrawsConsentId).toBe(consent.id);
  });

  it('serves the admin endpoints used while navigating', async () => {
    const [usersRes, keysRes, anomaliesRes] = await Promise.all([
      fetch(apiUrl('/api/users?role=Admin')),
      fetch(apiUrl('/api/keys')),
      fetch(apiUrl('/api/anomalies')),
    ]);

    expect([usersRes.status, keysRes.status, anomaliesRes.status]).toEqual([200, 200, 200]);

    const { users } = (await usersRes.json()) as {
      users: { role: string; password?: string }[];
    };
    expect(users.length).toBeGreaterThan(0);
    expect(users.every((u) => u.role === 'Admin')).toBe(true);
    expect(users.some((u) => 'password' in u)).toBe(false);
  });
});
