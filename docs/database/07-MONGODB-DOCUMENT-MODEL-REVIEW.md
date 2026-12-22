# CampusLink MongoDB Document Model Review

## Scope

This review evaluates:

- `docs/database/06-MONGODB-DOCUMENT-MODEL.md`
- `database/mongodb/sample-documents.json`

against the requirements matrix, the API contract, the Service Desk frontend,
and the approved PostgreSQL design.

No files were edited.

## Findings

| ID | Severity | Finding | Evidence | Recommended correction |
|---|---|---|---|---|
| M-1 | Informational | The model uses only `service_requests` and `service_request_events`. | The two-collection scope is stated in the document and represented in the sample JSON. Neither unsupported collections nor embedded comments/status history is introduced. | No correction required. |
| M-2 | Informational | `service_requests` fields match the current Service Desk summary behavior. | The API contract supports create/list/detail service-request operations; the frontend displays title, description, category, priority, status, requester, optional room, and timestamps. The model includes each persistence field needed for those operations. | No correction required. |
| M-3 | Low | The frontend's status-history response shape uses `oldStatus` and `newStatus`, while `service_request_events` uses `fromStatus` and `toStatus`. | `ServiceDesk.jsx` renders history with `item.oldStatus` and `item.newStatus`; it does not read `fromStatus` or `toStatus`. The MongoDB event field names are valid but require an API mapper for the current frontend detail response. | Decide whether event documents should use `oldStatus`/`newStatus` consistently or whether the API detail handler must map `fromStatus`/`toStatus` to `oldStatus`/`newStatus`. Do not add extra fields to MongoDB unless the mapping remains explicit. |
| M-4 | Low | Comment response assembly is implied but not included in the MongoDB ticket summary. | The frontend reads `comments` or `commentList` and fields such as `authorName`, `authorId`, `userName`, and `body`. The model correctly keeps comments in `service_request_events`, but the API response shape must assemble comment events and map `actorId` to an appropriate frontend author field. | Preserve separate storage and add an API/view mapping from comment events to the existing frontend response fields. |
| M-5 | Informational | ObjectId and UUID-string reference types are used correctly. | Ticket and event `_id` values are ObjectId values. `serviceRequestId` is an ObjectId reference to `service_requests._id`. PostgreSQL requester, actor, and room UUID references are strings. | No correction required. |
| M-6 | Informational | Date handling is explained and the sample JSON uses Extended JSON consistently. | All conceptual ticket and event timestamps are documented as MongoDB `Date` values. JSON timestamps use `$date`, and ObjectIds use `$oid`. The document explains conversion before insertion. | No correction required. |
| M-7 | Informational | Required and optional fields follow the current API payload. | `title`, `description`, `category`, `priority`, `requesterId`, and initial ticket status are required. `relatedRoomId` is optional. `_id`, creation/update timestamps, and event identifiers/timestamps are required by the model. | No correction required. |
| M-8 | Informational | Allowed ticket values match current frontend/API values. | Categories are `IT` and `Maintenance`; priorities are `normal`, `high`, and `low`; statuses are `open`, `in_progress`, and `resolved`. These match the Service Desk form and status tabs. | No correction required. |
| M-9 | Medium | Ticket `updatedAt` must remain the latest chronological ticket or event timestamp. | The sample values are internally consistent: ticket 1 is updated at 09:45 after a 09:40 status event and 09:45 comment; ticket 2 is updated at 15:20 after its comment; ticket 3 is updated at 16:10 after its resolution event and a comment at the same timestamp. | Keep `updatedAt` synchronized with the latest status/comment event. A comment or status event timestamp equal to or newer than `updatedAt` should trigger an update. |
| M-10 | Informational | Status-history event chains are internally consistent. | Ticket 1 changes from `open` to `in_progress`. Ticket 3 changes from `open` to `in_progress`, then to `resolved`; the final ticket status is `resolved`. The event transitions use distinct allowed statuses. | No correction required. |
| M-11 | Low | Ticket 2 has no status-change event because it remains open. | Its only event is a comment; the ticket summary remains `open`, which is consistent with not having a status transition. | No correction required. |
| M-12 | Informational | Sample UUID strings are syntactically valid UUID-like strings and are stored only as strings. | Requester and actor values use 8-4-4-4-12 hexadecimal-style PostgreSQL UUID strings. Room values use the same format and are not converted to ObjectIds or cross-database foreign keys. | No correction required unless the team chooses to replace the fictional UUID values with project seed UUIDs. |

## Collection review

### `service_requests`

The collection structure is appropriate for ticket summaries and list/detail
screens:

- `_id` is a MongoDB ObjectId.
- `_id` is separate from PostgreSQL UUID references.
- `requesterId` is a PostgreSQL user UUID string.
- `relatedRoomId` is an optional PostgreSQL room UUID string.
- Status, priority, and category values are constrained to the current UI/API.
- `createdAt` and `updatedAt` are Date values.

No embedded comments or status history appear in the ticket summary.

### `service_request_events`

The collection structure is appropriate for separate event documents:

- `_id` is a MongoDB ObjectId.
- `serviceRequestId` is an ObjectId reference to `service_requests._id`.
- `type` separates comments from status changes.
- `actorId` is a PostgreSQL user UUID string.
- Comment events contain `body`.
- Status-change events contain `fromStatus` and `toStatus`.

This confirms that comments and status history are not embedded in ticket
summaries.

## Sample consistency review

The sample file parses as JSON and contains:

- 3 `service_requests` documents
- 6 `service_request_events` documents
- 3 comment events
- 3 status-change events

All event `serviceRequestId` values refer to one of the three sample tickets.
The ticket status values and status-change chains are internally consistent.

## Timestamp consistency

- All sample dates use the documented Extended JSON `$date` representation.
- Ticket timestamps do not precede their `createdAt` values.
- Ticket 1 `updatedAt` reflects the later comment event.
- Ticket 2 `updatedAt` reflects the comment event.
- Ticket 3 `updatedAt` reflects the final status event and matching comment
  timestamp.
- Status transitions are in chronological order for ticket 3.

No timestamp value is stored as an ordinary JSON string in the sample file.

## Approval decision

**APPROVE WITH CORRECTIONS**

The collection separation, ObjectId/ObjectId-reference pattern, UUID-string
cross-database references, allowed values, and timestamp representations are
approved. The only required correction is to make the Service Desk API/detail
mapping explicit for status-history field names and comment author fields before
implementation. The MongoDB event document shape does not need unrelated fields
such as activity collections, ticket codes, integration data, or outbox data.
