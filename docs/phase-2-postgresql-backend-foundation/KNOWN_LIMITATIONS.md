# YAATRASANGI WAVE 2: KNOWN LIMITATIONS & DEFERRED WORK

**Technical Debt Tracking, Wave Boundaries & Honest Gap Analysis**

---

## 1. Scope Boundaries for Wave 2

Wave 2 focused strictly on PostgreSQL backend foundation, database reconciliation, migration baseline establishment, and connection lifecycle resilience. In accordance with project instructions, unrelated refactorings and out-of-scope domain additions were deliberately deferred.

---

## 2. Identified Limitations & Status Matrix

| Limitation / Gap | Current Status | Impact | Scheduled Phase |
|---|---|---|---|
| **PostgreSQL Runtime Verification via Docker** | **NOT VERIFIED** (Docker CLI not installed on host) | Local container spinup, live network connect, and DB restart persistence unverified on this host. | Verify on staging server / CI runner with Docker. |
| **Existing SQLite Data Migration** | **Category A: Clean Install Only** | Baseline migration does not migrate 65 records from `services/api/prisma/dev.db`. | Dedicated ETL script detailed in [SQLITE_TO_POSTGRESQL_DATA_MIGRATION_PLAN.md](file:///c:/Users/patel/OneDrive/Documents/Projects/yaatraSangi/docs/phase-2-postgresql-backend-foundation/SQLITE_TO_POSTGRESQL_DATA_MIGRATION_PLAN.md). |
| **Raw SQL Idempotency** | **Requires Prisma Engine** | Raw `migration.sql` lacks `IF NOT EXISTS` on enums; cannot be re-run directly via `psql`. | Managed exclusively via `prisma migrate deploy`. |
| **PostGIS Spatial Indexing** | **DEFERRED** | Coordinates stored as `Float?`; radius calculated via in-app Haversine. | Phase 3 / Catalog scaling (>1,000 items/city). |
| **Legacy Schema File Retention** | **RETAINED** | `database/prisma/schema.prisma` retained for historical audit without runtime impact. | Archive in Phase 3 cleanup. |
| **Service-Level Defense-in-Depth** | **GUARD-LEVEL ONLY** | Tenant isolation enforced at Controller/Guard level; service-level Prisma middleware pending. | Phase 3 multi-tenant middleware. |
| **Partner Subscription Domain** | **DEFERRED** | Subscription billing models and webhook handlers omitted from Wave 2 scope. | Wave 3 / Partner Business Management. |
