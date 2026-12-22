# CampusLink PostgreSQL ERD Review

## Scope

This review independently evaluates
[02-POSTGRESQL-ERD.dbml](02-POSTGRESQL-ERD.dbml) against:

- [01-requirements-matrix.md](01-requirements-matrix.md)
- [04-API-CONTRACT.md](../04-API-CONTRACT.md)
- [02-CAMPUSLINK-REQUIREMENTS.md](../02-CAMPUSLINK-REQUIREMENTS.md)
- [Backend SQL schema](../../backend/sql/schema.sql)
- Current backend route source under `backend/src`
- Actual frontend API usage under `frontend/src`

No model changes were made.

## Findings

| ID | Area | Finding and evidence | Severity | Recommended correction |
|---|---|---|---|---|
| PG-1 | Active reservation uniqueness | The ERD states in a note that active rows must be unique for `(room_id, reservation_date, time_slot)`, but it does not declare the conditional unique constraint. The API contract requires conflicts to prevent double booking, and the requirements state that concurrent active reservations for the same room, date, and slot must be prevented. The actual SQL schema expresses this as a partial unique index, while the DBML only documents it as a note. | High | Add a PostgreSQL partial unique constraint/index for `(room_id, reservation_date, time_slot)` where `status = 'active'`. Document that this is the database-level active-slot rule. |
| PG-2 | Room capacity constraint | `rooms.capacity` is `integer NOT NULL`, and the note says capacity must be greater than zero, but no DBML constraint declares `capacity > 0`. The room route and SQL schema both enforce a positive integer/correct existing constraint. A note is documentation rather than a database constraint. | Medium | Add the equivalent PostgreSQL `CHECK (capacity > 0)` rule to the room model and its design documentation. |
| PG-3 | Idempotency replay semantics | `reservations` has a unique `(user_id, idempotency_key)` pair, but it has no field or documented constraint that records the submitted request fingerprint. The API contract says repeated committed requests return the original result, while reuse of the same key with a different payload must be rejected. The `(user_id, key)` uniqueness alone detects reuse but cannot prove whether the replay payload is identical. | High | If idempotency remains in PostgreSQL scope, add a stored representation of the request fingerprint tied to the user and key, or formally record the unresolved implementation requirement and instructor decision before approving. The correction must not infer a value not present in the API contract; only the need for replay fingerprint comparison is established. |
| PG-4 | Case-insensitive email uniqueness | `users.email` is exactly unique, but login performs `lower(email) = lower($1)`. This can allow two stored addresses that differ only by case and can make an email lookup ambiguous. The current SQL schema also has only a normal exact `UNIQUE`, so this is a source-level inconsistency rather than unique to the ERD. | Medium | Require an instructor decision. Either add a database representation that guarantees case-insensitive uniqueness, such as a unique expression on `lower(email)`, or intentionally enforce exact-case registration and make login lookup exact. Do not leave the two behaviors inconsistent. |
| PG-5 | Room status default | The ERD declares `rooms.status` as defaulting to `available`. The current API room creation route supplies `status = 'available'` when omitted, but `backend/sql/schema.sql` declares the column with no schema default. The ERD therefore introduces a database default not currently present in the SQL source. | Low | Choose one behavior explicitly: align the ERD and SQL by adding the same database default if desired, or remove the DBML default and retain application-only defaulting. |
| PG-6 | Reservation status default/creation behavior | The ERD makes `reservations.status` required but provides no default. That is consistent with the existing SQL schema and avoids cancel/status assumptions. It does not conflict with the contract or current source. | Informational | No correction required. Future implementation should set `status` to `active` explicitly or use a deliberate schema default only if reviewed. |
| PG-7 | Room and reservation foreign keys | `buildings.campus_id -> campuses.id`, `rooms.building_id -> buildings.id`, `reservations.room_id -> rooms.id`, and `reservations.user_id -> users.id` are declared and are consistent with the source. The ERD does not declare delete/update actions, but no delete behavior is currently required by the contract or frontend. | Informational | No correction required unless delete semantics become a stated requirement. The current zero-or-many cardinalities are consistent with the FK nullability. |
| PG-8 | Relationship normalization | The ERD contains `campuses -> buildings -> rooms -> reservations` and no `rooms.campus_id`. A room's campus is derived through `rooms.building_id -> buildings.campus_id`. The room route performs exactly these joins and filters campus and building through `campuses` and `buildings`. | Informational | No correction required. Preserve this normalized relationship and do not add `campus_id` to rooms. |
| PG-9 | Reservation identity field | The ERD and SQL schema use `reservations.room_id`, not `resource_id`, and the API contract and frontend use `roomId`. This matches the requirements matrix and actual room queries, including availability checks and reservation lookups. | Informational | No correction required. |
| PG-10 | Common room query support | The ERD supports campus lookup through buildings, building lookup directly on rooms, room capacity/status filtering, room detail by primary key, and availability checks through reservations. It has the required FK and uniqueness structure for these current queries. | Informational | No correction required. The partial unique index from PG-1 is needed for database-level conflict support rather than ordinary query lookup. |
| PG-11 | Enum/domain scope | The ERD defines role values `student`, `staff`, `admin`, `administrator`; room statuses `available`, `maintenance`; reservation statuses `active`, `cancelled`; and the four fixed time slots. These match the SQL schema and route validation. | Informational | No correction required, subject to the separate role naming decision. |
| PG-12 | Unsupported entities | The ERD contains only `campuses`, `buildings`, `users`, `rooms`, and `reservations`. It does not add outbox, archive, integration, or MongoDB data structures. | Informational | No correction required. |

## Primary-key review

- All five tables use UUID primary keys.
- `uuid` and `gen_random_uuid()` match the existing PostgreSQL starter.
- Primary keys are explicitly declared and are not nullable.

## Foreign-key review

- `buildings.campus_id` is required and points to `campuses.id`.
- `rooms.building_id` is required and points to `buildings.id`.
- `reservations.room_id` is required and points to `rooms.id`.
- `reservations.user_id` is required and points to `users.id`.
- There is no unsupported foreign key from MongoDB service-request data to a
  PostgreSQL entity.

## Cardinality review

The modeled cardinalities are consistent with the requirements:

```text
campuses 1 ──────< buildings
buildings 1 ─────< rooms
rooms 1 ─────────< reservations
users 1 ──────────< reservations
```

No many-to-many or duplicated campus relationship is present.

## Nullability, uniqueness, and CHECK/domain review

- Required IDs and foreign keys are NOT NULL.
- Campus, building, room, user, and reservation names/status fields match current
  source expectations.
- Campus location is nullable; the source and API allow a campus record to
  expose it without defining a required value.
- Unique campus names, building names within a campus, room names within a
  building, user emails, and user/idempotency-key pairs are declared.
- Room status, reservation status, role, and time-slot enum constraints match
  current source values.
- The missing room `capacity` CHECK and missing active-reservation partial unique
  rule are database constraint deficiencies.

## Common application-query assessment

The model supports:

- User lookup by ID and login lookup by email.
- Campus list and campus-name ordering.
- Campus/building/room joins.
- Room detail by room ID.
- Room filtering by building, campus, capacity, status, date, and time slot.
- Active reservation counting.
- Reservation lookup by user, room, date, and time slot.
- Reservation owner and room relationships.

The model requires correction for database-level active-slot protection and
clear idempotency replay semantics before these reservation behaviors can be
considered fully represented.

## Verdict

**APPROVE WITH CORRECTIONS**
