# CampusLink Cross-Database Architecture Review

## Scope

This review checks the requirements matrix, approved PostgreSQL DBML/design,
MongoDB document model/sample data, API contract, and relevant frontend/backend
source. It evaluates data ownership, PostgreSQL normalization, MongoDB
references, API support, cross-database boundaries, sample IDs, event
references, timestamps, required fields, and data types.

No model files or application code were edited. No SQL or database operations
were generated or executed.

## Findings

| ID | Status | Area | Exact evidence | Recommended correction |
|---|---|---|---|---|
| XA-1 | PASS | PostgreSQL data ownership | The requirements matrix assigns campuses, buildings, rooms, users, reservations, and analytics counts to PostgreSQL. The PostgreSQL DBML and design contain only those authoritative entities. `auth.js` reads `users`, `dataRoutes.js` reads `rooms`/`reservations`, and `rooms.js` joins campuses/buildings/rooms. | Preserve these ownership boundaries. |
| XA-2 | PASS | MongoDB Service Desk ownership | The API contract assigns service-request lists, detail, comments, status changes, and service-request summary counts to MongoDB. The MongoDB model uses only `service_requests` and `service_request_events`. | Preserve the two-collection Service Desk boundary. |
| XA-3 | PASS | PostgreSQL room normalization | The DBML defines `rooms.building_id -> buildings.id -> campuses.id` and explicitly excludes `rooms.campus_id`. The SQL starter also has no `rooms.campus_id`; `rooms.js` derives campus data by joining `rooms -> buildings -> campuses`. | No correction. |
| XA-4 | PASS | Reservation room reference | PostgreSQL reservations use `room_id` in the DBML, approved design, SQL starter, and room availability query. The API contract and frontend use `roomId`. | No correction. |
| XA-5 | PASS | PostgreSQL relationship cardinalities | The model represents campuses 1-to-many buildings, buildings 1-to-many rooms, rooms 1-to-many reservations, and users 1-to-many reservations. `building_id`, `room_id`, and `user_id` are NOT NULL foreign keys. | No correction. |
| XA-6 | PASS | Active reservation uniqueness | The PostgreSQL design requires one active row per `(room_id, reservation_date, time_slot)`, and the SQL starter declares `reservations_active_slot_unique` with `where status = 'active'`. The API contract requires conflict behavior and the requirements prohibit double booking. | Before implementation, retain this database-level active-row constraint and application conflict handling. |
| XA-7 | PASS | Reservation idempotency shape | The PostgreSQL design and SQL starter use `(user_id, idempotency_key)` uniqueness and `room_id`, `reservation_date`, `time_slot`, and `created_at`. The API requires an `Idempotency-Key` header and repeated-result behavior. | Application replay logic must compare or otherwise handle the original request payload as designed; no distributed transaction or extra cross-database entity is needed. |
| XA-8 | PASS | Cross-database references are strings only | MongoDB `requesterId` and event `actorId` contain PostgreSQL user UUID strings. `relatedRoomId` contains a PostgreSQL room UUID string. The MongoDB model explicitly says these are not foreign keys. | No correction. |
| XA-9 | PASS | No cross-database foreign key | PostgreSQL has no MongoDB `_id` reference. MongoDB has no PostgreSQL UUID foreign-key constraint. `relatedRoomId`, `requesterId`, and `actorId` are ordinary string identifiers. | Do not add PostgreSQL FK constraints or MongoDB foreign-key definitions for cross-database IDs. |
| XA-10 | PASS | No distributed ACID transaction assumed | Reservation creation is scoped to PostgreSQL plus a future integration/outbox concern. Service Desk events are scoped to MongoDB. The architecture uses independent database ownership rather than a shared cross-database transaction. | Keep PostgreSQL reservation writes and MongoDB ticket/event writes independent; use the project's future integration mechanism rather than assuming cross-database ACID. |
| XA-11 | PASS | MongoDB ticket identifiers | The sample `_id` values are 24-character hexadecimal strings enclosed in Extended JSON `$oid`; they are valid MongoDB ObjectId representations. | No correction. |
| XA-12 | PASS | MongoDB event references | All six event documents set `serviceRequestId` to a `$oid` value. These values reference the three ticket `_id` values: `671000000000000000000001`, `671000000000000000000002`, and `671000000000000000000003`. | No correction. |
| XA-13 | PASS | PostgreSQL UUID-string references | The sample requester, actor, and room values are 8-4-4-4-12 UUID-shaped hexadecimal strings. They remain strings, as required. They are fictional and do not claim to match existing seed users or rooms. | Replace with actual seeded UUIDs only when real sample data is introduced. |
| XA-14 | PASS | Ticket required fields | Each `service_requests` sample contains `_id`, `requesterId`, `title`, `description`, `category`, `priority`, `status`, `createdAt`, and `updatedAt`; `relatedRoomId` is correctly optional. | No correction. |
| XA-15 | PASS | Ticket allowed values | Categories are `IT` or `Maintenance`, priorities are `normal`/`high`/`low`, and statuses are `open`/`in_progress`/`resolved`, matching the frontend and API contract. | No correction. |
| XA-16 | PASS | Event field separation | The event collection has separate comment and `status_changed` documents. Comments contain `body`; status changes contain `fromStatus` and `toStatus`. No comments or history are embedded in ticket summaries. | No correction. |
| XA-17 | PASS | Timestamp types and conversion | Ticket and event timestamps use Extended JSON `$date`. The model explains conversion of ISO strings to MongoDB `Date` objects before insertion. | No correction. |
| XA-18 | PASS | Sample timestamp consistency | Ticket 1 is created at 09:15, status-changed at 09:40, commented at 09:45, and updated at 09:45. Ticket 2 is created at 15:00, commented at 15:20, and updated at 15:20. Ticket 3 is created at 10:30, status-changed at 13:05 and 16:10, commented at 16:10, and updated at 16:10. | No correction. |
| XA-19 | ISSUE | Status-history API field mapping is unresolved | `ServiceDesk.jsx` renders `oldStatus` and `newStatus`, while the MongoDB event model stores `fromStatus` and `toStatus`. The API contract does not prescribe exact history field names. | Define one explicit API/detail mapping so the frontend receives `oldStatus` and `newStatus`, or update the frontend contract and implementation together. Do not embed duplicate fields in MongoDB without need. |
| XA-20 | ISSUE | Comment API author mapping is unresolved | `ServiceDesk.jsx` accepts `authorName`, `authorId`, `userName`, or falls back to `User`, while MongoDB stores `actorId`. The API contract only requires a comment body and a created comment. | Define and implement a comment response mapping that converts `actorId` to the frontend's chosen author field, with names resolved from PostgreSQL if names are required. |
| XA-21 | ISSUE | Service Desk routes are currently placeholders | `backend/src/routes.js` returns HTTP 501 for list/create/detail/comment/status operations; `backend/src/db/mongodb.js` is also unfinished and has TODO comments for service-request operations. The API shape exists in `frontend/src/lib/api.js` and `ServiceDesk.jsx`, but actual persistence is not implemented. | Implement the placeholder routes only after the MongoDB model is approved, preserving the contract and using MongoDB `ObjectId` parsing plus PostgreSQL UUID-string validation. |
| XA-22 | ISSUE | Existing MongoDB index TODO references an excluded collection name | `ensureMongoIndexes()` in `backend/src/db/mongodb.js` creates an index for `activity_logs`, but the approved MongoDB model uses `service_request_events` and explicitly excludes `activity_logs`. | Replace or remove the `activity_logs` index reference during MongoDB implementation; do not add `activity_logs` to the model. |
| XA-23 | ISSUE | Reservation API operations are placeholders | `backend/src/routes.js` returns 501 for reservation list/create/cancel, although PostgreSQL reservation fields and routes are modeled. The frontend already sends `roomId`, date, time slot, and idempotency-key data. | Implement the reservation routes in the future implementation phase with transaction, conflict, cancellation, and replay behavior. |
| XA-24 | PASS | MongoDB and PostgreSQL analytics ownership is separable | `analytics/summary` reads PostgreSQL room/reservation counts and MongoDB open/in-progress request counts. It combines results at the API level, not as a distributed transaction or cross-database join. | No correction. |
| XA-25 | PASS | Integration/outbox data is kept outside the approved relational and Service Desk models | The approved PostgreSQL design and MongoDB model exclude outbox, integration events, Change Streams, and archives. The existing SQL starter contains an outbox table and `dataRoutes.js` reads integration events/outbox only in future/starter integration code. | Do not fold future integration entities into the Service Desk or core relational model. |

## API operation support

### Supported by the current data models

- User login and current-user lookup: PostgreSQL `users`.
- Campus list: PostgreSQL `campuses`.
- Room list/detail/create/update: PostgreSQL `rooms`, `buildings`, and
  `campuses`, with `building_id` and normalized campus lookup.
- Dashboard resource and active reservation counts: PostgreSQL `rooms` and
  `reservations`.
- Service Desk ticket list/create/detail/comment/status: MongoDB
  `service_requests` and `service_request_events`, with PostgreSQL UUID strings
  for users and optional rooms.
- Dashboard open/in-progress service-request count: MongoDB
  `service_requests`.

### Not yet implemented in the backend

- Reservation list/create/cancel.
- Service-request list/create/detail/comment/status.
- Analytics export.
- Integration status/process-pending.

These implementation gaps are distinct from data-model gaps. The backend
placeholder behavior is known in the current starter and must not be represented
as completed persistence.

## Cross-database boundary assessment

PostgreSQL owns transactional campus, room, user, and reservation data.
MongoDB owns Service Desk ticket summaries and separate event documents.
There is no cross-database foreign key. PostgreSQL UUIDs may be copied into
MongoDB as strings for normal display/reference use, but MongoDB cannot enforce
their existence or updates in PostgreSQL.

The architecture also does not assume that writes across PostgreSQL and MongoDB
are one ACID transaction. Any future reservation-to-MongoDB synchronization
must be implemented explicitly and can remain eventually consistent rather than
being modeled as a shared transaction.

## Final decision

**APPROVED WITH CORRECTIONS**

The core ownership boundaries, PostgreSQL normalization, MongoDB collection
separation, ObjectId/event references, UUID-string handling, and sample
timestamps are internally consistent. Corrections are implementation/API
mapping issues: status-history names, comment author mapping, placeholder route
implementation, and removal of the stale `activity_logs` implementation
reference. No cross-database foreign key or distributed transaction is assumed.
