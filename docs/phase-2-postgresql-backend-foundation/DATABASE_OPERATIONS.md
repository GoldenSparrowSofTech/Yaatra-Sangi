# YAATRASANGI WAVE 2: DATABASE OPERATIONS RUNBOOK

**Operational Runbook for Local Development, Staging, and Production Environments**

---

## 1. Environment Setup & Credential Boundaries

### 1.1. Local Development via Docker Compose
To start the standard YaatraSangi development database and cache:
```bash
# Start PostgreSQL (port 5432) and Redis (port 6379)
docker compose up -d postgres redis

# Check service health
docker compose ps
```

**Development Default Coordinates (LOCAL ONLY):**
- **Host:** `127.0.0.1`
- **Port:** `5432`
- **User:** `travel_user`
- **Password:** `travel_password`
- **Database:** `travel_db`
- **URL:** `postgresql://travel_user:travel_password@localhost:5432/travel_db?schema=public`

> [!CAUTION]
> The `travel_user / travel_password` credentials are strictly for isolated local workstations. NEVER reuse these credentials in staging or production environments.

### 1.2. Staging & Production Credential Policy
- Production database credentials must be unique, high-entropy secrets generated via cryptographically secure generators (min 32 characters).
- Never commit production passwords or connection strings to Git.
- Set via host environment or secret management systems (e.g. AWS Secrets Manager, HashiCorp Vault):
  - `POSTGRES_USER`
  - `POSTGRES_PASSWORD` (Mandatory: startup fails if empty)
  - `POSTGRES_DB`
  - `JWT_SECRET` (Mandatory: startup fails if < 32 characters)
  - `REDIS_PASSWORD` (Mandatory in production)
- In production (`docker-compose.prod.yml`), database ports (`5432`) and Redis ports (`6379`) are completely unexposed to the host internet; they reside exclusively on the private internal Docker bridge `yaatrasangi-network`.

---

## 2. Migration Execution Commands

### 2.1. Applying Migrations (Development & CI)
```bash
cd services/api

# Apply all pending migrations via versioned tracking
npx prisma migrate deploy

# Generate Prisma Client after schema changes
npx prisma generate
```

### 2.2. Seeding Development Data
```bash
cd services/api

# Populate destinations, hotels, taxis, restaurants, and packages
npx ts-node prisma/seed.ts
```

---

## 3. Safe Backup & Disaster Recovery Procedures

> [!IMPORTANT]
> The database recovery procedure must NEVER use destructive options (such as `pg_restore -c` or dropping active production tables). Direct overwrite of a production database is strictly prohibited.

### 3.1. Standard Logical Backup

#### Local Development Backup:
```bash
pg_dump -h 127.0.0.1 -p 5432 -U travel_user -d travel_db -F c -b -v -f "./backups/local_backup_$(date +%Y%m%d_%H%M%S).dump"
```

#### Production Backup:
```bash
pg_dump -h $POSTGRES_HOST -p $POSTGRES_PORT -U $POSTGRES_USER -d $POSTGRES_DB -F c -b -v -f "/backups/prod_backup_$(date +%Y%m%d_%H%M%S).dump"

# Generate SHA256 checksum immediately
sha256sum "/backups/prod_backup_$(date +%Y%m%d_%H%M%S).dump" > "/backups/prod_backup_$(date +%Y%m%d_%H%M%S).dump.sha256"
```

### 3.2. Safe Multi-Stage Restoration Workflow

To prevent catastrophic data loss from corrupt backup archives, follow this 9-step recovery protocol:

```mermaid
flowchart TD
    Step1["1. Verify Backup Integrity (sha256sum + pg_restore -l)"] --> Step2["2. Provision Separate Temporary DB (travel_db_test_restore)"]
    Step2 --> Step3["3. Restore Archive into Temporary DB"]
    Step3 --> Step4["4. Validate Row Counts & Foreign Key Integrity"]
    Step4 --> Step5["5. Run Application Health & Read Check on Temp DB"]
    Step5 --> Step6["6. Obtain Lead Architect / Human Sign-off"]
    Step6 --> Step7["7. Put API in Maintenance Mode"]
    Step7 --> Step8["8. Atomic Database Swap / Re-route Connection"]
    Step8 --> Step9["9. Verify Live Service & Archive Old DB"]
```

#### Step 1: Verify Backup Archive Integrity
```bash
# Verify checksum
sha256sum -c /backups/prod_backup_20261121.dump.sha256

# Verify archive headers and list contents without writing
pg_restore -l /backups/prod_backup_20261121.dump > /dev/null
```

#### Step 2: Provision Isolated Verification Database
```bash
psql -h $POSTGRES_HOST -U $POSTGRES_USER -d postgres -c "CREATE DATABASE travel_db_test_restore;"
```

#### Step 3: Restore into Isolated Verification Database
```bash
pg_restore -h $POSTGRES_HOST -p $POSTGRES_PORT -U $POSTGRES_USER -d travel_db_test_restore -v /backups/prod_backup_20261121.dump
```

#### Step 4: Validate Restored Database
```sql
\c travel_db_test_restore
SELECT COUNT(*) FROM "User";
SELECT COUNT(*) FROM "Destination";
SELECT COUNT(*) FROM "Hotel";
SELECT COUNT(*) FROM "Taxi";
SELECT COUNT(*) FROM "Restaurant";
```

#### Step 5: Run Application Compatibility Checks
Test API against `travel_db_test_restore` using health probe:
```bash
DATABASE_URL="postgresql://$POSTGRES_USER:$POSTGRES_PASSWORD@$POSTGRES_HOST:$POSTGRES_PORT/travel_db_test_restore" npm --prefix services/api test
```

#### Step 6: Human Approval & Maintenance Mode
Notify stakeholders and transition API service to temporary maintenance mode.

#### Step 7: Atomic Database Rename / Promotion
```sql
\c postgres
-- Terminate existing connections to active database
SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'travel_db' AND pid <> pg_backend_pid();

-- Atomic rename of databases
ALTER DATABASE travel_db RENAME TO travel_db_archive_pre_restore;
ALTER DATABASE travel_db_test_restore RENAME TO travel_db;
```

#### Step 8: Post-Restoration Verification & Live Traffic Release
Verify `PrismaService` connects and `isHealthy()` returns true before opening traffic.
