# CampusLink PostgreSQL Design

## Scope

This design covers the PostgreSQL entities required by the current CampusLink MVP:
campuses, buildings, users, rooms, and reservations. PostgreSQL is authoritative
for campus/facility data, authenticated users, reservations, and reservation
analytics. MongoDB remains authoritative for service requests and their data.

No PostgreSQL integration outbox, archive, audit, or monitoring tables are included
because the request explicitly excludes future integration/outbox structures.
No MongoDB collections are modeled here.

## Entity definitions

### campuses

| Field | PostgreSQL type | Nullability | Key / constraint |
|---|---|---|---|
| `id` | `uuid` | NOT NULL | Primary key; generated with `gen_random_uuid()` |
| `name` | `text` | NOT NULL | Unique |
| `location` | `text` | NULL | Optional display location |

### buildings

| Field | PostgreSQL type | Nullability | Key / constraint |
|---|---|---|---|
| `id` | `uuid` | NOT NULL | Primary key; generated with `gen_random_uuid()` |
| `campus_id` | `uuid` | NOT NULL | Foreign key to `campuses.id` |
| `name` | `text` | NOT NULL | Unique with `campus_id` |

The room-to-campus relationship is normalized through `buildings`. Rooms do not
contain `campus_id`.

### users

| Field | PostgreSQL type | Nullability | Key / constraint |
|---|---|---|---|
| `id` | `uuid` | NOT NULL | Primary key; generated with `gen_random_uuid()` |
| `email` | `text` | NOT NULL | Unique |
| `password_hash` | `text` | NOT NULL | Used for login password verification |
| `role` | `user_role` enum / `CHECK` value set | NOT NULL | `student`, `staff`, `admin`, or `administrator` |
| `name` | `text` | NOT NULL | Display name |

The role set follows the existing SQL starter and role middleware. The current
requirements call the administrator role "Administrator", while the starter also
accepts `admin`.

### rooms

| Field | PostgreSQL type | Nullability | Key / constraint |
|---|---|---|---|
| `id` | `uuid` | NOT NULL | Primary key; generated with `gen_random_uuid()` |
| `building_id` | `uuid` | NOT NULL | Foreign key to `buildings.id` |
| `name` | `text` | NOT NULL | Unique with `building_id` |
| `capacity` | `integer` | NOT NULL | `CHECK (capacity > 0)` |
| `status` | `room_status` enum / `CHECK` value set | NOT NULL | `available` or `maintenance`; no database default |

### reservations

| Field | PostgreSQL type | Nullability | Key / constraint |
|---|---|---|---|
| `id` | `uuid` | NOT NULL | Primary key; generated with `gen_random_uuid()` |
| `room_id` | `uuid` | NOT NULL | Foreign key to `rooms.id` |
| `user_id` | `uuid` | NOT NULL | Foreign key to `users.id` |
| `reservation_date` | `date` | NOT NULL | Must identify a valid reservation date |
| `time_slot` | `reservation_time_slot` enum / `CHECK` value set | NOT NULL | One of the four project-defined slots |
| `status` | `reservation_status` enum / `CHECK` value set | NOT NULL | `active` or `cancelled`; no database default |
| `idempotency_key` | `text` | NOT NULL | Unique with `user_id` |
| `created_at` | `timestamptz` | NOT NULL | Creation timestamp; default `now()` |

## CHECK and domain rules

- `campuses.name` is unique.
- `buildings.campus_id` references an existing campus.
- `(buildings.campus_id, buildings.name)` is unique.
- `users.email` is unique.
- `users.role` is one of `student`, `staff`, `admin`, or `administrator`.
- `rooms.building_id` references an existing building.
- `(rooms.building_id, rooms.name)` is unique.
- `rooms.capacity > 0`.
- `rooms.status` is `available` or `maintenance`.
- `reservations.room_id` references an existing room.
- `reservations.user_id` references an existing user.
- `reservations.time_slot` is exactly `08:00-10:00`, `10:00-12:00`,
  `13:00-15:00`, or `15:00-17:00`.
- `reservations.status` is `active` or `cancelled`.
- `(reservations.user_id, reservations.idempotency_key)` is unique.
- An active reservation conflicts if another row with the same `room_id`,
  `reservation_date`, and `time_slot` also has `status = 'active'`. A partial
  unique constraint on active rows is required for database-level protection;
  it is a data-integrity rule, not a general performance index.
- The room, date, and slot determine double-booking eligibility; arbitrary
  time ranges are not accepted.

## Relationships and cardinalities

```text
campuses 1 ──────< buildings
buildings 1 ─────< rooms
rooms 1 ─────────< reservations
users 1 ──────────< reservations
```

- One campus has zero or many buildings.
- One building belongs to exactly one campus and may contain zero or many rooms.
- One room belongs to exactly one building and may have zero or many reservations.
- One user may create zero or many reservations.
- One reservation belongs to exactly one room and exactly one user.

## Brief design rationale

The model separates campus, building, room, user, and reservation responsibilities
so that campus ownership is derived from the building hierarchy instead of
duplicating `campus_id` on rooms. Reservation records use `room_id` directly.
Unique keys protect natural application identities such as campus names,
building names within a campus, room names within a building, user emails, and
idempotent reservation replay keys. Enum types or equivalent CHECK constraints
restrict the currently supported roles and status values.

The active-reservation rule is conditional: cancelled reservations must remain
historical rows and must not participate in a new active double-booking check.
The idempotency key is modeled as a user-scoped replay key. Request-fingerprint
comparison is application validation and is not represented as an additional
stored PostgreSQL field.

## Assumptions

- UUID primary keys and `gen_random_uuid()` are used consistently, matching the
  existing SQL starter.
- `location` is optional on a campus.
- `password_hash` is stored only for authentication and is not exposed by API
  responses.
- `created_at` is retained for reservation creation chronology and matches the
  existing SQL schema and database-design documentation.
- `admin` and `administrator` are both accepted role spellings in the current
  backend and SQL starter.
- Room status has no database default; the application supplies `available`
  when room creation does not provide another supported status.
- Reservation status has no database default; reservation creation must set
  `active` explicitly.
- Foreign-key delete and update actions use database/application defaults until
  delete behavior is specified by the instructor. No cascade or archive behavior
  is included in this design.
- Cancelled reservation rows are retained rather than deleted.
- A reservation idempotency key is unique for each user, matching the existing
  SQL schema.
- The time slot enum is a fixed project rule and not an official campus schedule.

## Unresolved questions for instructor review

1. Should PostgreSQL enforce case-insensitive unique emails, or only exact email
   uniqueness? The login lookup is currently case-insensitive, while the SQL
   starter uses an exact unique constraint.
2. Should one canonical administrator role remain (`administrator`) and retire
   `admin`, or should both remain accepted?
3. Is `location` nullable and free text, or should it become required or
   structured in a later iteration?
4. Should the active-slot partial uniqueness rule be implemented in PostgreSQL
   at the schema level in addition to application transaction logic?
5. Which reservations may be cancelled: only the owning user, or also an
   administrator, and how should staff differ?
6. What is the exact definition of an eligible/still-cancellable reservation
   (for example, whether past reservations may be cancelled)?
7. Does an idempotency-key replay require a stored request fingerprint beyond
   `room_id`, `reservation_date`, and `time_slot`, or is the existing
   `(user_id, idempotency_key)` uniqueness sufficient for this MVP?
8. Should foreign-key deletion restrict referenced users, rooms, campuses, or
   buildings, or should a separate retention policy be defined before deletions
   are implemented?
9. Should `admin` and `administrator` be collapsed into one canonical role in
   PostgreSQL, or should both remain accepted values?
