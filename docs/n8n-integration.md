# n8n Employee Directory Integration

Peoplevate exposes one fixed, read-only API surface for n8n: an employee directory containing
only basic work information. It is separate from the human API and from any general-purpose
public API. There are no write operations, webhooks, configurable scopes or endpoints for other
third-party products.

The integration does **not** return employee contact details, government identifiers, financial
data or account data. Names, employee numbers and internal employee IDs are still personal data,
so this is a limited-data interface, not an anonymous one. Apply the organisation's lawful basis,
access review and retention rules to the n8n workflow and its stored data.

## Endpoints

| Method | Path                                          | Authentication | Purpose                  |
| ------ | --------------------------------------------- | -------------- | ------------------------ |
| `GET`  | `/api/integrations/n8n/employees`             | n8n credential | Paged employee directory |
| `GET`  | `/api/integrations/n8n/employees/:employeeId` | n8n credential | One employee             |
| `GET`  | `/api/n8n-credentials`                        | Admin session  | List credential metadata |
| `POST` | `/api/n8n-credentials`                        | Admin session  | Issue a credential       |
| `POST` | `/api/n8n-credentials/:id/revoke`             | Admin session  | Revoke a credential      |

An n8n credential cannot call the human API, including the credential-management endpoints. A
human access token cannot call the n8n endpoints.

## Issue and configure a credential

An active Admin creates the credential from the human API. No credential is seeded or configured
by an environment variable.

```bash
curl -sS -X POST "https://peoplevate.example.com/api/n8n-credentials" \
  -H "Authorization: Bearer <ADMIN_ACCESS_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"label":"n8n production","expiresInDays":90}'
```

The response contains the credential metadata and the raw `key` **once**:

```json
{
  "credential": {
    "id": "00000000-0000-4000-8000-000000000010",
    "label": "n8n production",
    "keyPrefix": "pv_n8n_12345678",
    "status": "active",
    "createdAt": "2027-01-02T00:00:00.000Z",
    "expiresAt": "2027-04-02T00:00:00.000Z",
    "lastUsedAt": null,
    "revokedAt": null
  },
  "key": "pv_n8n_<64 hexadecimal characters>"
}
```

`expiresInDays` is optional: the default is 90 days and the maximum is 365. Copy the key directly
into an n8n credential; the API stores only its SHA-256 hash and a short display prefix. The raw
key cannot be retrieved again. If it is lost, revoke it and issue another.

In the n8n HTTP Request node choose **Generic Credential Type → Header Auth**, with:

- Header name: `Authorization`
- Header value: `Bearer <n8n credential>`

Keep the key in the n8n credential store. Do not put it in a URL, query string, node expression,
workflow JSON, source control, API response log or support message. Use HTTPS in production and
ensure the reverse proxy does not record the `Authorization` header or response bodies.

## Read employees

Send the n8n credential in the `Authorization` header.

```bash
curl -sS "https://peoplevate.example.com/api/integrations/n8n/employees?page=1&pageSize=50" \
  -H "Authorization: Bearer <N8N_KEY>"
```

### List inputs

All filters are optional and exact-match. Unknown query parameters are rejected rather than
ignored.

| Parameter        | Format                                 | Meaning                              |
| ---------------- | -------------------------------------- | ------------------------------------ |
| `employeeNumber` | `EMP-YYYY-NNNN`                        | HR employee number                   |
| `departmentId`   | UUID                                   | Department ID from a returned record |
| `roleId`         | UUID                                   | Job-role ID from a returned record   |
| `status`         | `NEW_HIRE`, `PROBATION`, `ACTIVE`, ... | Employment status                    |
| `page`           | integer, 1–1000, default 1             | Page number                          |
| `pageSize`       | integer, 1–100, default 50             | Records per page                     |

`roleId` filters the employee's job role (`Position`), not their RBAC account role. The full
status set is `NEW_HIRE`, `PROBATION`, `ACTIVE`, `ON_LEAVE` and `TERMINATED`.

There is no free-text, name or email search. Records are ordered by employee number and then
employee ID. Soft-deleted records are excluded; terminated employees remain visible with status
`TERMINATED` and can be excluded with the `status` filter.

For one employee, use the returned `employeeId`:

```bash
curl -sS "https://peoplevate.example.com/api/integrations/n8n/employees/<EMPLOYEE_ID>" \
  -H "Authorization: Bearer <N8N_KEY>"
```

A missing or soft-deleted employee returns `404`.

## Response contract

A list response has a `data` array and page metadata:

```json
{
  "data": [
    {
      "employeeId": "00000000-0000-4000-8000-000000000001",
      "employeeNumber": "EMP-2027-0001",
      "name": { "first": "Alex", "last": "Example" },
      "role": {
        "id": "00000000-0000-4000-8000-000000000002",
        "name": "Staff Engineer"
      },
      "department": {
        "id": "00000000-0000-4000-8000-000000000003",
        "name": "Engineering"
      },
      "status": "ACTIVE"
    }
  ],
  "pagination": {
    "page": 1,
    "pageSize": 50,
    "total": 1,
    "totalPages": 1
  }
}
```

The detail endpoint returns `{ "data": <record> }`. The record has exactly those six top-level
properties. Role and department IDs are organisational metadata included so that they can be
used as filters; they are not employee PII. `employeeNumber` is the HR-assigned identifier,
while `employeeId` is the stable internal UUID used by the detail endpoint.

### Included

- Internal employee ID and HR employee number
- First and last name
- Job role ID and name
- Department ID and name
- Employment status

### Never selected, decrypted or returned

- Email, phone, address or emergency contacts
- Date of birth or gender
- National or other government identifiers
- Salary, bank, tax or other financial data
- Manager, avatar, documents, hire date, employment type, timestamps or soft-delete metadata
- Account/user identifiers, login data or RBAC access role

The read service uses an explicit database projection for the allowlisted columns and constructs
the response field by field. It does not call the human employee service or decrypt any field.

## Rotation, expiry and revocation

Issue a replacement, update the n8n credential, verify a read, then revoke the old key:

```bash
curl -sS -X POST "https://peoplevate.example.com/api/n8n-credentials/<CREDENTIAL_ID>/revoke" \
  -H "Authorization: Bearer <ADMIN_ACCESS_TOKEN>"
```

Revocation is idempotent and takes effect on the next request. Expired, revoked, unknown and
malformed keys all receive the same generic `401`. `GET /api/n8n-credentials` returns metadata
only, including `status` (`active`, `expired` or `revoked`) and `lastUsedAt`; it never returns a
key or hash.

## Errors and limits

Credential-management validation uses the same error envelope as the read API:

```json
{
  "error": "Invalid request",
  "code": "invalid_request",
  "fields": ["pageSize"],
  "requestId": "00000000-0000-4000-8000-000000000020"
}
```

`fields` contains only known schema field names and is omitted when none apply. Submitted
values, unknown parameter names, keys and database errors are never echoed. The read API
returns:

| Status | `code`            | Meaning                                                         |
| ------ | ----------------- | --------------------------------------------------------------- |
| `400`  | `invalid_request` | Invalid employee number, UUID, enum, bound or unknown parameter |
| `401`  | `unauthorized`    | Missing, malformed, expired, revoked or bad key                 |
| `404`  | `not_found`       | Employee absent or soft-deleted                                 |
| `429`  | `rate_limited`    | Per-credential or baseline request budget reached               |
| `500`  | `internal_error`  | Unexpected server failure; no details are exposed               |

Read responses set `Cache-Control: no-store`. The n8n read budget is 60 requests per minute per
credential, in addition to the default per-IP API budget (300 requests per minute unless the
operator changes `API_RATE_LIMIT_PER_MIN`). The limiters are process-local and do not coordinate
across replicas.

## Audit and data retention

Every successful n8n read writes an application audit event before the data is sent. It uses
the existing `EMPLOYEES` / `READ` audit entries and names the credential as the actor
(`n8n:<credentialId>`). A detail read records the employee ID. A list read records the page and
number of results only: filters, returned names, employee numbers and excluded fields are not
written. Credential issuance and revocation are audited without the key, hash or label. A read
is not successful if that audit insert fails.

The audit log is not tamper-evident and covers only actions performed by this API. A list audit
entry does not enumerate every employee returned. Copies created after delivery are outside the
API's control.

**n8n can retain node output.** Its execution history may store the entire response, including
names and employee IDs, in the n8n database. Configure execution saving and data pruning to the
organisation's retention policy, restrict access to execution data, and never add a node that
logs the response. Apply equivalent retention controls to reverse-proxy and monitoring logs.

This integration adds no general API-key platform, OAuth grant, configurable scope, write
operation or webhook. Credential management has no web interface; use the Admin API above.
