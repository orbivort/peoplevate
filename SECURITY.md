# Security Policy

## Reporting a Vulnerability

We take security seriously. If you discover a security vulnerability in
Peoplevate, please report it responsibly.

**Do NOT open a public issue for security vulnerabilities.** Instead, report it privately
through GitHub's
[private vulnerability reporting](https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing/privately-reporting-a-security-vulnerability)
(_Security → Report a vulnerability_ on this repository), with the following details:

- A description of the vulnerability and its impact
- Steps to reproduce (if applicable)
- Affected versions / components

We will acknowledge your report within a reasonable timeframe and work with you
to understand and address it. We will not share your details without permission.

## Security Highlights

- PII and salary data are **encrypted at rest** with AES-256-GCM using
  `FIELD_ENCRYPTION_KEY`. Salaries and national IDs are stored only as ciphertext,
  passwords only as argon2 hashes, and no salary, national ID or secret is written to a log.
- Passwords are hashed with **argon2**; JWT secrets and encryption keys require
  at least 32 characters and are environment-only (never committed).
- **RBAC** is enforced on both frontend routes and backend middleware.
- Record changes (CREATE / UPDATE / DELETE) via database triggers, plus logins, document
  downloads, DSAR exports, consent decisions and retention purges, produce **AuditLog** entries
  with salaries redacted.
- The audit log rejects `UPDATE` and `DELETE` through database triggers, but it has no hash chain
  or external anchor: a database owner can disable those triggers. Record views are not captured.
  Do not treat it as standalone evidence.

## Responsible Disclosure

If you follow responsible disclosure (above), we will not take legal action
against you regarding your report, provided you act in good faith and do not
access or destroy data beyond what is necessary to demonstrate the issue.
