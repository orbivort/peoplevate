# Peoplevate Documentation

This directory holds the user-facing documentation for **Peoplevate**, the self-hosted auditable HR
system of record. It is the primary reference for operators, administrators, HR staff, and
developers who install and run the product.

## Documentation Set

| Document                                      | Audience                                  | Purpose                                                                                                             |
| --------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| [Usage Guide](./usage-guide.md)               | All users, HR, managers, admins           | How to use each functional module, role-based workflows, and frontend routes. Start here.                           |
| [Roles & Permissions](./roles-permissions.md) | Admins, HR managers, operators            | The RBAC role matrix and capability mapping across the system.                                                      |
| [API Overview](./api-overview.md)             | Developers maintaining the web app        | Internal REST reference for the backend API.                                                                        |
| [n8n Integration](./n8n-integration.md)       | Admins, operators, integration developers | Fixed read-only employee directory, credential lifecycle, limits and data-handling requirements.                    |
| [Architecture](./architecture.md)             | Developers, DevOps, maintainers           | Repository map, dependency rule, configuration flow, and development/production topologies.                         |
| [Deployment](./deployment.md)                 | Operators, DevOps, admins                 | How to deploy and operate Peoplevate in production, including the Compose stack and the published container images. |

## Where Things Live

- **Product README** — [`../README.md`](../README.md) covers prerequisites, installation, common scripts, and environment variables.
- **Contributing** — [`../CONTRIBUTING.md`](../CONTRIBUTING.md) covers development setup, conventions, and testing.
- **Architecture** — [`./architecture.md`](./architecture.md) records the repository map and why the workspaces, shared packages, environment handling and Docker stacks are shaped the way they are.
- **Security policy** — [`../SECURITY.md`](../SECURITY.md) describes how to report vulnerabilities.

## Suggested Reading Order

1. **Usage Guide** — how the application behaves and what the audit trail captures.
2. **Roles & Permissions** — to plan accounts and understand access control.
3. **Deployment** — if you are standing up Peoplevate for the first time.
4. **Architecture** — if you are changing the code or the deployment topology.
