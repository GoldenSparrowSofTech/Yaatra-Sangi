# YAATRASANGI — SQLITE TO POSTGRESQL DATA MIGRATION PLAN

**Investigation Findings, Feasibility Analysis & Safe ETL Runbook**

---

## 1. Executive Summary & Categorization

Following the inspection of the repository's SQLite database files:
- `database/prisma/dev.db` (208 KB): Verified to contain **0 records** across all 17 tables (legacy abandoned schema).
- `services/api/prisma/dev.db` (106 KB): Contains **52 total records** across active catalog and seed tables.

### Definitive Conclusion
The current Prisma migration infrastructure (`20261121000000_init_postgresql_baseline/migration.sql`) is:
> **Category A: Suitable ONLY for a clean PostgreSQL installation.**

It creates the target schema DDL (tables, enums, indexes, constraints) but does **NOT** transfer, transform, or backfill populated rows from the SQLite database. Attempting to deploy this baseline without a dedicated data extraction script would result in an empty PostgreSQL database.

---

## 2. Source SQLite Inventory (`services/api/prisma/dev.db`)

Exact row count audit executed on 2026-11-21 via Node.js SQLite inspection:

| Table | Row Count | Primary Key Type | Sample / Key Attributes |
|---|---|---|---|
| `Destination` | 9 | `String (UUID)` | Goa, Manali, Udaipur, Kerala, Varanasi, Jaipur, etc. |
| `PlaceToVisit` | 21 | `Int (Autoincrement)` | FK to `Destination.id` |
| `Hotel` | 12 | `Int (Autoincrement)` | FK to `Destination.id`, optional `ownerId` |
| `Tour` | 10 | `Int (Autoincrement)` | FK to `Destination.id` |
| `Package` | 3 | `Int (Autoincrement)` | Unique slug, stringified highlights |
| `Taxi` | 3 | `Int (Autoincrement)` | Unique slug, stringified features |
| `Restaurant` | 3 | `Int (Autoincrement)` | Unique slug, stringified features |
| `User` | 4 | `String (UUID)` | Test users: admin, traveler, partner driver, hotelier |
| `Booking` | 0 | `String (UUID)` | Empty (zero historical records) |
| `Ride` | 0 | `String (UUID)` | Empty (zero historical records) |
| `Review` | 0 | `Int (Autoincrement)` | Empty (zero historical records) |
| **Total** | **65 rows** | | |

---

## 3. Data Transformation & Mapping Rules

When migrating from SQLite to PostgreSQL, the following datatype translations must be applied:

1. **Identifiers & Sequences:**
   - For `String (UUID)` tables (`User`, `Destination`): Retain original UUID strings verbatim.
   - For `Int (Autoincrement)` tables (`PlaceToVisit`, `Hotel`, `Tour`, `Taxi`, `Restaurant`, `Package`, `Review`):
     - Insert existing integer IDs explicitly.
     - **Post-load sequence synchronization**: Execute `SELECT setval(pg_get_serial_sequence('"Hotel"', 'id'), max(id)) FROM "Hotel";` for every autoincrement table.
2. **Timestamps:**
   - SQLite stores timestamps as integer epoch or ISO strings.
   - Convert to ISO-8601 strings with timezone offset (`TIMESTAMPTZ`).
3. **Monetary Values (`Decimal`):**
   - SQLite stores numbers as Float or Real.
   - Parse floats to fixed-point two-decimal strings (`price.toFixed(2)`).
4. **Enums:**
   - `User.role`: Cast lowercase/uppercase role strings to uppercase `Role` enum (`Role[role]`).
   - `BookingType`, `BookingStatus`, `RideStatus`, `VehicleType`: Map strings to PostgreSQL enum equivalents.

---

## 4. Execution Sequence & Dependency Order

To satisfy PostgreSQL foreign key constraints, data must be inserted in strict topological order:

```mermaid
flowchart TD
    User["1. User (UUID)"] --> Hotel["3. Hotel (Int)"]
    Destination["2. Destination (UUID)"] --> Hotel
    Destination --> PlaceToVisit["4. PlaceToVisit (Int)"]
    Destination --> Tour["5. Tour (Int)"]
    Destination --> Standalone["6. Taxi, Restaurant, Package (Int)"]
    SyncSeq["7. Sync PostgreSQL Sequences (setval)"]
```

---

## 5. Safe ETL Migration Runbook (Step-by-Step)

### Step 1: Pre-Migration Backup & Checksum
Create an immutable snapshot of `services/api/prisma/dev.db` and record its SHA256:
```bash
cp services/api/prisma/dev.db services/api/prisma/dev.db.bak_$(date +%Y%m%d)
certutil -hashfile services/api/prisma/dev.db SHA256 > services/api/prisma/dev.db.sha256
```

### Step 2: Provision Disposable Target PostgreSQL
```bash
docker run --name pg-migration-test -e POSTGRES_PASSWORD=test -e POSTGRES_DB=travel_test -p 5439:5432 -d postgres:15-alpine
```

### Step 3: Apply Baseline DDL to Target
```bash
DATABASE_URL="postgresql://postgres:test@localhost:5439/travel_test?schema=public" npx prisma migrate deploy
```

### Step 4: Execute Data Transfer Script
A dedicated Node.js migration script extracts from SQLite, transforms fields, and batch-inserts into PostgreSQL using Prisma Client or parameterized SQL.

### Step 5: Post-Load Sequence Synchronization
```sql
SELECT setval(pg_get_serial_sequence('"PlaceToVisit"', 'id'), COALESCE(max(id), 1)) FROM "PlaceToVisit";
SELECT setval(pg_get_serial_sequence('"Hotel"', 'id'), COALESCE(max(id), 1)) FROM "Hotel";
SELECT setval(pg_get_serial_sequence('"Tour"', 'id'), COALESCE(max(id), 1)) FROM "Tour";
SELECT setval(pg_get_serial_sequence('"Taxi"', 'id'), COALESCE(max(id), 1)) FROM "Taxi";
SELECT setval(pg_get_serial_sequence('"Restaurant"', 'id'), COALESCE(max(id), 1)) FROM "Restaurant";
SELECT setval(pg_get_serial_sequence('"Package"', 'id'), COALESCE(max(id), 1)) FROM "Package";
```

### Step 6: Verification & Parity Audit
Run row count queries against both databases:
- `SELECT COUNT(*) FROM Destination` (Must equal 9)
- `SELECT COUNT(*) FROM Hotel` (Must equal 12)
- `SELECT COUNT(*) FROM PlaceToVisit` (Must equal 21)
- Verify zero orphan records on foreign keys.

### Step 7: Contingency & Failure Recovery
If validation fails at any point:
1. Target database is dropped (`DROP DATABASE travel_test`).
2. SQLite database remains untouched.
3. Zero impact to active applications.
