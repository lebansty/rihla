---
name: db-migration
description: Change the Rihla Prisma schema safely — new models/fields, enum value changes, data backfills — and ship the migration to production. Use whenever prisma/schema.prisma changes.
---

# Database migration

Production applies migrations automatically: the container runs `npx prisma migrate deploy` on every start
(see `Dockerfile` CMD). The production DB holds live demo data, so a migration must work on existing rows.

## Steps
1. Edit `prisma/schema.prisma`.
2. Create the migration locally:
   ```bash
   npx prisma migrate dev --name <short_snake_name>    # creates prisma/migrations/<ts>_<name>/migration.sql
   ```
   Read the generated SQL. If Prisma wants to reset the DB, stop — write the SQL by hand instead (step 3).
3. **Enums: Postgres can't drop or rename a value in place.** Hand-write the migration the way
   `20261219200000_full_payout_after_delivery` does:
   - first migrate data off the old values (`UPDATE … SET status = 'NEW' WHERE status = 'OLD'`),
   - `ALTER TYPE "X" RENAME TO "X_old"`, `CREATE TYPE "X" AS ENUM (...)`,
   - `ALTER TABLE … ALTER COLUMN c DROP DEFAULT`, `… TYPE "X" USING (c::text::"X")`, restore the default,
   - `DROP TYPE "X_old"`.
   Then `npx prisma migrate deploy` to apply it and `npx prisma generate`.
4. New required columns on existing tables need a default or a backfill in the same migration.
5. Update everything that reads the changed data:
   - the seed: `src/modules/admin/seed.ts` (also used by admin "Reset demo"),
   - state machines (`trips/stateMachine.ts`, `credit/drawdownMachine.ts`) and their tests,
   - status chips/labels in `src/components/status.tsx`, the i18n dict, e2e assertions.
   Find the uses with grep across `src`, `prisma`, `e2e`.
6. Run `npm run seed`, then `/verify`.
7. Commit the migration folder together with the schema. Never edit a migration that has already been
   pushed to `main` — production has applied it. Add a new one instead.

## Checking production after deploy
```bash
ssh -i ~/.ssh/rihla_deploy_ci deploy@191.215.57.23 'cd /opt/rihla && docker compose logs app --tail 40'
```
Look for `migrations have been successfully applied` (or `No pending migrations`). If a migration fails,
the app container restarts in a loop and the deploy job's health wait fails — see `/deploy` (rollback).
