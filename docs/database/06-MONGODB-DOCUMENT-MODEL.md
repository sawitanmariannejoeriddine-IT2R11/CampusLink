# CampusLink MongoDB Service Desk Document Model

## Scope

MongoDB owns the Service Desk ticket summaries and their separate comment and
status-history documents. The model uses only:

- `service_requests`
- `service_request_events`

PostgreSQL remains authoritative for users and rooms. MongoDB stores PostgreSQL
UUID references as strings and does not create cross-database foreign keys.

No comments or status history are embedded in `service_requests`. Each comment
and status change is stored in `service_request_events` and linked back to a
ticket by `serviceRequestId`.

## `service_requests`

The `service_requests` collection stores the current summary needed for ticket
lists and ticket detail headers.

| Field | MongoDB type | Required | Allowed or rule |
|---|---|---|---|
| `_id` | `ObjectId` | Yes | MongoDB-generated ticket identifier |
| `requesterId` | `string` | Yes | PostgreSQL `users.id` UUID stored as a string |
| `title` | `string` | Yes | Non-empty ticket title |
| `description` | `string` | Yes | Non-empty ticket description |
| `category` | `string` | Yes | `IT` or `Maintenance` |
| `priority` | `string` | Yes | `normal`, `high`, or `low` |
| `status` | `string` | Yes | `open`, `in_progress`, or `resolved` |
| `relatedRoomId` | `string` | No | PostgreSQL `rooms.id` UUID stored as a string |
| `createdAt` | `Date` | Yes | Ticket creation timestamp |
| `updatedAt` | `Date` | Yes | Timestamp of the latest ticket update |

The ticket title, description, category, priority, status, requester, and
timestamps correspond to the current API and Service Desk frontend. The optional
`relatedRoomId` corresponds to `relatedRoomId` in the service-request creation
payload.

The frontend may also display `relatedRoom` or a room name, but those are
presentation fields and are not stored as MongoDB fields here. A MongoDB ticket
uses only `relatedRoomId`; room names can be obtained from PostgreSQL only when
a joined response is explicitly implemented.

## `service_request_events`

This collection separates comments and status history from the ticket summary.
Every event refers to a ticket by MongoDB `ObjectId`.

| Field | MongoDB type | Required | Allowed or rule |
|---|---|---|---|
| `_id` | `ObjectId` | Yes | MongoDB-generated event identifier |
| `serviceRequestId` | `ObjectId` | Yes | `_id` of the referenced `service_requests` document |
| `type` | `string` | Yes | `comment` or `status_changed` |
| `actorId` | `string` | Yes | PostgreSQL `users.id` UUID of the actor |
| `createdAt` | `Date` | Yes | Event timestamp |
| `body` | `string` | Comment events only | Non-empty comment text |
| `fromStatus` | `string` | Status-change events only | `open`, `in_progress`, or `resolved` |
| `toStatus` | `string` | Status-change events only | `open`, `in_progress`, or `resolved` |

An event must use exactly the fields appropriate to its type:

- `comment`: `body` is required; `fromStatus` and `toStatus` are omitted.
- `status_changed`: `fromStatus` and `toStatus` are required; `body` is omitted.
- `fromStatus` and `toStatus` must differ.

The frontend reads comments and status history separately in the ticket detail
view. `service_request_events` supplies those separate event streams without
embedding either stream in `service_requests`.

## Reference and type rules

- `service_requests._id` and `service_request_events._id` are MongoDB `ObjectId`
  values.
- `service_request_events.serviceRequestId` is an `ObjectId` that refers to
  `service_requests._id`.
- PostgreSQL user UUIDs are stored in `requesterId` and `actorId` as strings.
- PostgreSQL room UUIDs are stored in `relatedRoomId` as strings.
- MongoDB does not require or model PostgreSQL foreign-key constraints.

## Timestamp representation

Conceptually, `createdAt`, `updatedAt`, and event `createdAt` are MongoDB `Date`
values with UTC semantics. JavaScript applications should convert ordinary ISO
8601 JSON strings to `Date` objects before insertion:

```javascript
new Date("2026-11-12T09:40:00Z")
```

The sample JSON uses MongoDB Extended JSON so ObjectIds and dates remain
unambiguous:

- `{"$oid":"..."}` represents an `ObjectId`.
- `{"$date":"2026-11-12T09:40:00Z"}` represents a MongoDB `Date`.

Before insertion through MongoDB drivers, convert the sample's `$oid` values to
actual `ObjectId` instances and `$date` values to `Date` instances. JSON strings
that are not converted are strings, not MongoDB ObjectIds or Dates.

## Filtering and consistency

The ticket collection supports the current Service Desk filters:

- status: `open`, `in_progress`, or `resolved`
- priority: `normal`, `high`, or `low`
- category: `IT` or `Maintenance`
- requester: `requesterId`
- optional room: `relatedRoomId`

Event filtering uses `serviceRequestId`, and the optional ticket detail view
can separate events by `type`. The ticket `status` must agree with the latest
chronological `status_changed` event for that ticket. `updatedAt` must be equal
to or later than `createdAt` and must reflect the latest ticket or event update
represented in the model.

