# Scoped Administrator Private Schema Migration: 2026-11-29

This rehearsal migrates only a copied MySQL datadir inside a private bwrap and
systemd-run unit. It never writes the shared database, account store, cache,
Docker resources, source tree, or deployment.

The exclusive migration tool is
[`scripts/migrate-owned-scoped-admin-schema.mjs`](/home/my/workspace/ainfra/aibiz/scripts/migrate-owned-scoped-admin-schema.mjs).
It copies the retained MySQL 5.7.41 bytes, imports the retained schema-only
snapshot, adds `SYS_ROLE_MEMBER.ENABLED INT NULL` from the authoritative UAA
model, reads `information_schema`, performs a logical no-data backup and restore
into a second private schema, and removes the copied binary tree before sealing
the private report.

The focused test is:

```text
node --test scripts/tests/migrate-owned-scoped-admin-schema.test.mjs
```

The migration is the required precondition for the candidate mapper and
disabled-binding/same-token revocation checks. It does not start UAA or Redis,
create a role, bootstrap an account, or execute HTTP; those steps remain gated
on a successful private migration report and owner-model review.
