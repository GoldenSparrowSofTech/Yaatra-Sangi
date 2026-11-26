# YAATRASANGI WAVE 2: SECURITY & AUTHORIZATION REVIEW

**Database Access Layer, Multi-Identity IDOR Verification & Remaining Security Risks**

---

## 1. Security Architecture & Threat Model

The database access layer serves as the boundary between application business logic and persistent state. Wave 2 evaluated four core security dimensions:
1. Production Credential & Connection Integrity (Fail-Fast)
2. SQL Injection & Query Parameterization
3. Tenant Isolation & IDOR Protection (Multi-Identity Testing)
4. Secret & Environment Variable Exposure

---

## 2. Multi-Identity & IDOR Verification Results

### 2.1. Guard Implementation: `TenantOwnershipGuard`
- Path: `services/api/src/common/guards/tenant-ownership.guard.ts`
- Intercepts requests carrying `@RequireOwnership()`.
- Validates that the resource ownership parameter matches the authenticated token identity (`req.user.id`).
- Checks across URL path parameters (`req.params`), JSON request bodies (`req.body`), and query parameters (`req.query`).
- Administrative override strictly restricted to `SUPER_ADMIN` and `ADMIN`.

### 2.2. Multi-Identity Unit Test Execution
- Suite: `services/api/src/common/guards/tenant-ownership.guard.spec.ts` (11/11 tests passed)
- Explicit multi-identity verification test matrix:

| Test Case | Actor Identity | Target Resource / Payload | Result |
|---|---|---|---|
| User A self-access | `user-a-111` (TRAVELLER) | `userId: 'user-a-111'` | **ALLOWED** |
| Cross-user IDOR access (URL) | `user-a-111` (TRAVELLER) | `userId: 'user-b-222'` | **BLOCKED (ForbiddenException)** |
| Cross-user IDOR update (Body) | `user-a-111` (TRAVELLER) | Body: `{ userId: 'user-b-222' }` | **BLOCKED (ForbiddenException)** |
| Cross-business IDOR (URL) | `business-a-owner` (HOTEL_OWNER) | `ownerId: 'business-b-owner'` | **BLOCKED (ForbiddenException)** |
| Cross-business IDOR (Body tampering) | `business-a-owner` (HOTEL_OWNER) | Body: `{ ownerId: 'business-b-owner' }` | **BLOCKED (ForbiddenException)** |
| Cross-tenant Staff access | `staff-1` (HOTEL_STAFF) | `userId: 'other-hotel-owner'` | **BLOCKED (ForbiddenException)** |
| Query-string parameter injection | `attacker-1` (TRAVELLER) | Query: `?ownerId=victim-owner` | **BLOCKED (ForbiddenException)** |
| Administrative oversight | `admin-1` (SUPER_ADMIN) | `userId: 'other-user'` | **ALLOWED** |

---

## 3. Secret Management & Production Hardening

- **Local Development Coordinates:** `travel_user / travel_password` are strictly for isolated workstations.
- **Production Guardrails:**
  - `docker-compose.prod.yml` isolates database ports (`5432`) and Redis ports (`6379`) entirely from public host exposure.
  - Fail-fast enforcement: `POSTGRES_PASSWORD:?POSTGRES_PASSWORD must be set` and `JWT_SECRET:?JWT_SECRET must be set in production`.
- **Log Sanitation:** Database connection strings containing passwords are never logged; `PrismaService` emits structured lifecycle messages without connection string interpolation.

---

## 4. Remaining Security Risks & Scope Boundaries

While critical authentication, role validation, and tenant ownership guards are verified, the following architectural risks remain for subsequent phases:

1. **Service-Level Defense-in-Depth:**
   - Currently, several service methods (e.g. in `vendor.service.ts` or `hotels.service.ts`) execute database queries without mandatory `where: { ownerId }` scoping if called internally without passing through `TenantOwnershipGuard`.
   - *Mitigation Plan:* Introduce Prisma client middleware or extension in Phase 3 that automatically injects tenant-scoping clauses into all update/delete operations.
2. **Audit Logging for Security Events:**
   - IDOR rejection attempts emit `ForbiddenException` but do not currently write structured security audit events to a dedicated SIEM/audit table.
   - *Mitigation Plan:* Integrate an audit logging interceptor during Phase 3.
