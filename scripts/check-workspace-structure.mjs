#!/usr/bin/env node
/**
 * Workspace structure guard.
 *
 * Enforces the two layout rules the monorepo relies on but cannot express in
 * `pnpm-workspace.yaml` alone:
 *
 *   1. Every direct child of `apps/` and `packages/` is a workspace package,
 *      i.e. contains a `package.json`. A stray directory is usually a leftover
 *      from a move and silently drops out of the installed workspace.
 *   2. Dependency direction is one-way: apps -> packages. No manifest may
 *      depend on an app (`@peoplevate/api`, `@peoplevate/web`,
 *      `@peoplevate/e2e`), whether through dependencies, devDependencies,
 *      peerDependencies or optionalDependencies.
 *
 * Every violation is listed and the process exits non-zero, so this can run in
 * CI and as a local pre-flight check. It only uses the Node.js standard
 * library.
 *
 * Usage:
 *   node scripts/check-workspace-structure.mjs
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Workspace roots: `apps/` holds deployables, `packages/` holds libraries. */
const WORKSPACE_ROOTS = ['apps', 'packages'];

/** Package names that live under `apps/`; nothing may depend on them. */
const APP_PACKAGE_NAMES = new Set(['@peoplevate/api', '@peoplevate/web', '@peoplevate/e2e']);

/** Manifest fields that can declare a dependency on another package. */
const DEPENDENCY_FIELDS = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
];

const violations = [];

/** Reads and parses a manifest, recording a violation when it is unreadable. */
function readManifest(manifestPath, relativePath) {
  try {
    return JSON.parse(readFileSync(manifestPath, 'utf8'));
  } catch (error) {
    violations.push(`${relativePath}: unreadable or invalid package.json (${error.message})`);
    return null;
  }
}

for (const root of WORKSPACE_ROOTS) {
  const rootPath = join(repoRoot, root);

  for (const entry of readdirSync(rootPath)) {
    // Skip dot-entries (editor/OS leftovers) and plain files at the root level.
    if (entry.startsWith('.')) continue;
    const packageDir = join(rootPath, entry);
    if (!statSync(packageDir).isDirectory()) continue;

    const relativeManifest = `${root}/${entry}/package.json`;
    const manifestPath = join(packageDir, 'package.json');

    let hasManifest = true;
    try {
      statSync(manifestPath);
    } catch {
      hasManifest = false;
    }
    if (!hasManifest) {
      violations.push(
        `${relativeManifest}: missing — every ${root}/* directory must be a workspace package`,
      );
      continue;
    }

    const manifest = readManifest(manifestPath, relativeManifest);
    if (!manifest) continue;

    for (const field of DEPENDENCY_FIELDS) {
      for (const name of Object.keys(manifest[field] ?? {})) {
        if (!APP_PACKAGE_NAMES.has(name)) continue;
        violations.push(
          `${relativeManifest}: ${field} depends on app package "${name}" — dependencies must flow apps -> packages`,
        );
      }
    }
  }
}

if (violations.length > 0) {
  console.error('Workspace structure check failed:\n');
  for (const violation of violations) {
    console.error(`  - ${violation}`);
  }
  process.exitCode = 1;
} else {
  console.log(
    'Workspace structure OK: apps/* and packages/* are well-formed and dependencies flow apps -> packages.',
  );
}
