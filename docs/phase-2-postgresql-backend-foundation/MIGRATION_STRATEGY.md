# YAATRASANGI WAVE 2: MIGRATION STRATEGY & RUNBOOK

**PostgreSQL Migration Lifecycle, Baseline Deployment & Data Protection**

---

## 1. Migration Architecture & Idempotency Analysis

To transition YaatraSangi from an unversioned SQLite development setup to an enterprise-grade PostgreSQL environment without data loss or service disruption, Wave 2 defines a forward-only, transactional migration framework.

### Critical Idempotency & Execution Distinctions

It is essential to distinguish between the three distinct layers of migration execution:

1. **Migration Engine History Tracking (`_prisma_migrations`):**
   - Prisma tracks applied migrations in the metadata table `_prisma_migrations` using checksums and state records (`migration_name`, `checksum`, `finished_at`).
   - Running `npx prisma migrate deploy` repeatedly is **idempotent and safe** because Prisma checks `_prisma_migrations` and skips previously executed files.

2. **Raw SQL Script Characteristics:**
   - The generated baseline file (`20261121000000_init_postgresql_baseline/migration.sql`) contains standard PostgreSQL DDL statements (`CREATE TYPE`, `CREATE TABLE`, `CREATE INDEX`).
   - Standard PostgreSQL does not support `CREATE TYPE IF NOT EXISTS` syntax. Therefore, executing `migration.sql` as a raw SQL script via `psql` outside of the Prisma CLI on an existing database is **NOT idempotent** and would fail on already existing types or tables.
   - **Rule:** Never execute migration SQL scripts directly via raw database clients without migration engine tracking.

3. **Transactional DDL & Failure Recovery:**
   - PostgreSQL executes DDL within a single transaction block.
   - If any statement in `migration.sql` fails during execution, PostgreSQL rolls back the entire transaction atomically, leaving the database completely clean without partial schema artifacts.

---

## 2. Baseline Migration Specification

- **Location:** `services/api/prisma/migrations/20261121000000_init_postgresql_baseline/`
- **Artifact:** `migration.sql`
- **Lock File:** `migration_lock.toml` (`provider = "postgresql"`)
- **Scope:** Complete foundational PostgreSQL schema (5 Enums, 11 Tables, 22 Indexes, Foreign Key Constraints).
- **Target Category:** **Category A: Clean Installation Baseline.** (For existing SQLite data migration, see [SQLITE_TO_POSTGRESQL_DATA_MIGRATION_PLAN.md](file:///c:/Users/patel/OneDrive/Documents/Projects/yaatraSangi/docs/phase-2-postgresql-backend-foundation/SQLITE_TO_POSTGRESQL_DATA_MIGRATION_PLAN.md)).

---

## 3. Step-by-Step Migration Execution Procedure

### 3.1. Local Development / Disposable Environments
1. Start PostgreSQL and Redis via Docker Compose:
   ```bash
   docker compose up -d postgres redis
   ```
2. Set the environment variable in `services/api/.env`:
   ```env
   DATABASE_URL="postgresql://travel_user:travel_password@localhost:5432/travel_db?schema=public"
   ```
3. Apply migrations using the Prisma CLI:
   ```bash
   cd services/api
   npx prisma migrate deploy
   ```
4. Seed initial destinations and directory listings:
   ```bash
   npx ts-node prisma/seed.ts
   ```

### 3.2. Production / Staging Deployment
1. Verify database connectivity:
   ```bash
   pg_isready -h $POSTGRES_HOST -p $POSTGRES_PORT -U $POSTGRES_USER -d $POSTGRES_DB
   ```
2. Take a pre-migration database snapshot:
   ```bash
   pg_dump -h $POSTGRES_HOST -U $POSTGRES_USER -d $POSTGRES_DB -F c -b -v -f /backups/pre_migration_$(date +%Y%m%d).dump
   ```
3. Apply pending migrations forward-only:
   ```bash
   npx prisma migrate deploy
   ```
4. Verify migration state in metadata table:
   ```sql
   SELECT migration_name, finished_at, rolled_back_at FROM _prisma_migrations ORDER BY started_at DESC LIMIT 5;
   ```

---

## 4. Data Preservation Guarantees

- **Zero In-Place Destruction:** Existing SQLite databases (`services/api/prisma/dev.db` and `database/prisma/dev.db`) remain preserved and untouched.
- **Forbidden Commands:** `prisma migrate reset`, `DROP DATABASE`, and `TRUNCATE` are prohibited across all operational scripts.
- **Forward-Only Migrations:** All subsequent changes must be introduced via incremental, forward-only migrations created via `prisma migrate dev --create-only`.

---

## 5. Non-Destructive Disaster Recovery Runbook

For complete step-by-step restoration procedures, refer to [DATABASE_OPERATIONS.md](file:///c:/Users/patel/OneDrive/Documents/Projects/yaatraSangi/docs/phase-2-postgresql-backend-foundation/DATABASE_OPERATIONS.md#3-safe-backup--disaster-recovery-procedures).
Restorations must **always** be performed to an isolated temporary verification database first before any production promotion or traffic cutover.
