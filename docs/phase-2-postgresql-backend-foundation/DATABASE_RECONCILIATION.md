# YAATRASANGI WAVE 2: DATABASE RECONCILIATION REPORT

**Authoritative Schema Identification, Model Drift Resolution & Geospatial Strategy**

---

## 1. Schema Inventory & Analysis

Prior to Wave 2, three competing Prisma schemas existed within the repository:

| Schema Path | Provider | Primary Models | Status in Wave 2 |
|---|---|---|---|
| `database/prisma/schema.prisma` | SQLite | `User`, `RefreshToken`, `Destination`, `Hotel`, `RoomType`, `RoomInventory`, `TaxiCompany`, `TaxiVehicle`, `Restaurant`, `LocalRide`, `LocalRideBooking`, `TourPackage`, `TourPackageBooking`, `Subscription` | **Legacy/Archived**. Verified 0 rows in underlying SQLite database; not referenced by API runtime code; kept for audit history. |
| `services/api/prisma/schema.prisma` | SQLite | `User`, `Destination`, `PlaceToVisit`, `Hotel`, `Tour`, `Booking`, `Ride`, `Taxi`, `Restaurant`, `Package`, `Review` | **Authoritative Target**. Upgraded to PostgreSQL provider, enriched with PostgreSQL types, enums, and indexes. |
| `services/api/prisma/schema.postgres.prisma` | PostgreSQL | `User`, `Destination`, `PlaceToVisit`, `Hotel`, `Tour`, `Booking`, `Ride`, `Taxi`, `Restaurant`, `Package`, `Review` | **Reference Specification**. Reconciled and consolidated into canonical schema. |

---

## 2. Key Conflicts & Resolutions

### 2.1. Authoritative Schema Location
- **Conflict:** ADR-003 recommended `database/prisma/schema.prisma`, while the active NestJS API was wired to `services/api/prisma/schema.prisma`.
- **Resolution:** `services/api/prisma/schema.prisma` was confirmed as the single authoritative schema. It co-locates directly with the API Dockerfile, NestJS `PrismaService`, backend test runner, and `@prisma/client` dependency. `database/prisma/schema.prisma` is documented as legacy.

### 2.2. Identifier Strategy: Autoincrement vs UUID
- **Conflict:** `schema.postgres.prisma` maintained `Int @id @default(autoincrement())` for catalog entities (`Hotel`, `Taxi`, `Restaurant`, `Package`, `Tour`, `PlaceToVisit`, `Review`), whereas `database/prisma/schema.prisma` used UUID strings.
- **Resolution:** Retained `Int @id @default(autoincrement())` for all catalog entities. The mobile application contracts (`apps/traveller-mobile/src/types/index.ts`) explicitly define `Taxi.id: number` and `Hotel.id: string | number`. Altering IDs to UUIDs would break active mobile and web consumer contracts without functional benefit. UUIDs remain used for root identity and session entities (`User`, `Destination`, `Booking`, `Ride`).

### 2.3. Amenities, Features, and Highlights Types
- **Conflict:** `schema.postgres.prisma` specified `Json` for `Hotel.amenities`, `Taxi.features`, `Restaurant.features`, `Package.highlights`, and `Booking.details`. In contrast, `hotels.service.ts` executes `.split(',')` on `hotel.amenities`, and `seed.ts` loads stringified payloads.
- **Resolution:**
  - `Hotel.amenities`: Retained as `String?` (comma-separated list), preventing runtime `TypeError: hotel.amenities.split is not a function`.
  - `Taxi.features`, `Restaurant.features`, `Package.highlights`: Retained as `String` (JSON-encoded text), with backend service parsers cleanly extracting arrays (`typeof f === 'string' ? JSON.parse(f) : f`).
  - `Booking.details`: Retained as `String?` for structured itinerary metadata.

### 2.4. Enums and Role Definitions
- **Conflict:** SQLite schema used loose strings (`role String @default("TRAVELLER")`, `status String`).
- **Resolution:** Upgraded to strongly typed PostgreSQL native enums:
  - `Role`: `TRAVELLER`, `HOTEL_OWNER`, `HOTEL_STAFF`, `TAXI_OWNER`, `DRIVER`, `ADMIN`, `SUPER_ADMIN`.
  - `BookingType`: `HOTEL`, `CAB`, `TOUR`, `PACKAGE`.
  - `BookingStatus`: `PENDING`, `HELD`, `PENDING_PAYMENT`, `CONFIRMED`, `COMPLETED`, `CANCELLED`, `EXPIRED`.
  - `RideStatus`: `REQUESTED`, `ACCEPTED`, `STARTED`, `COMPLETED`, `CANCELLED`.
  - `VehicleType`: `BIKE`, `AUTO`, `CAB`, `AMBULANCE`.

---

## 3. Geospatial Strategy & PostGIS Technical Analysis

### 3.1. Current Spatial Architecture: `Float?` Coordinates
- Currently, `Destination`, `Hotel`, and `Ride` store geographic coordinates as standard IEEE 754 double precision floating point columns (`latitude Float?`, `longitude Float?`).
- **Performance Characteristics:**
  - Simple distance calculation uses in-application Haversine formulas.
  - Suitable for discovery listings filtered first by city (`location = 'Goa'`) or destination ID where the candidate result set is small (< 100 items).
  - **Limitations:** Does NOT provide native spatial indexing (such as GiST or R-Tree indexes). Bounding-box or radius filtering across unpartitioned tables requires full table scans.

### 3.2. PostGIS Target Architecture & Introduction Criteria
PostGIS was deferred in Wave 2 to prevent runtime crashes on standard managed PostgreSQL instances without compiled PostGIS shared object libraries.

PostGIS will be introduced in a future dedicated phase when any of the following criteria are met:
1. **Catalog Density Threshold:** Any single destination or city catalog exceeds 1,000 active service listings, where application-level radius filtering introduces CPU/latency bottlenecks.
2. **True Geofencing & Polygon Queries:** Introduction of complex service zone polygons (e.g. municipal taxi zones, delivery boundaries, restricted zones) requiring `ST_Contains` or `ST_Intersects`.
3. **Nearest-Neighbor Spatial Indexing:** Requirement for indexed `ORDER BY location <-> ST_MakePoint(lng, lat)` queries with sub-millisecond response times under high concurrency.
4. **CI/CD Platform Standardization:** Standardized container builds with PostGIS binaries verified across local developer workstations, GitHub Actions runners, and staging cloud clusters.

---

## 4. Comprehensive Model Reconciliation Matrix

| Model | Primary Key | Key Fields & Types | Indexes | Wave 2 Status |
|---|---|---|---|---|
| `User` | `String (UUID)` | `email String @unique`, `role Role`, `isActive Boolean`, `createdAt Timestamptz` | `email`, `role` | Authoritative |
| `Destination` | `String (UUID)` | `name String`, `state String`, `country String`, `lat/lng Float?` | `name` | Authoritative |
| `PlaceToVisit` | `Int (Autoincrement)` | `destinationId String (FK)`, `name String`, `description String?` | `destinationId` | Authoritative |
| `Hotel` | `Int (Autoincrement)` | `destinationId String (FK)`, `ownerId String? (FK)`, `price Decimal(10,2)`, `amenities String?`, `isVerified/isActive Boolean` | `destinationId`, `[isVerified, isActive]`, `ownerId` | Authoritative |
| `Tour` | `Int (Autoincrement)` | `destinationId String (FK)`, `price Decimal(10,2)`, `duration String?` | `destinationId` | Authoritative |
| `Booking` | `String (UUID)` | `userId String (FK)`, `type BookingType`, `status BookingStatus`, `totalAmount Decimal(10,2)`, `holdExpiresAt Timestamptz` | `userId`, `status`, `holdExpiresAt`, `idempotencyKey (UQ)` | Authoritative (Preserved Wave 1 Quarantine) |
| `Ride` | `String (UUID)` | `userId String (FK)`, `driverId String? (FK)`, `vehicleType VehicleType`, `status RideStatus`, `price Decimal(10,2)` | `userId`, `driverId`, `status` | Authoritative (Preserved Wave 1 Quarantine) |
| `Taxi` | `Int (Autoincrement)` | `slug String @unique`, `price Decimal(10,2)`, `features String`, `perKm Boolean` | `location`, `slug (UQ)` | Authoritative |
| `Restaurant` | `Int (Autoincrement)` | `slug String @unique`, `priceForTwo Decimal(10,2)`, `cuisine String`, `features String` | `location`, `slug (UQ)` | Authoritative |
| `Package` | `Int (Autoincrement)` | `slug String @unique`, `price Decimal(10,2)`, `destination String`, `highlights String` | `destination`, `slug (UQ)` | Authoritative |
| `Review` | `Int (Autoincrement)` | `userId String (FK)`, `targetType String`, `targetId String`, `rating Int` | `[targetType, targetId]`, `userId` | Authoritative |
