# PlaySlot architecture

```mermaid
flowchart LR
    P[Customer or administrator] -->|HTTPS| N[Nginx edge]
    N --> W[React SPA and same-origin API proxy]
    W -->|REST /api/v1| A[Express modular monolith]
    A --> M[Validation, sessions and permissions]
    M --> S[Venues, slots, bookings and admin metrics]
    S -->|Prisma transactions| D[(MySQL 8)]
    G[CI and migrations] --> D
```

```mermaid
erDiagram
    USER ||--o{ REFRESH_SESSION : has
    REFRESH_SESSION ||--o{ REFRESH_TOKEN : rotates
    USER ||--o{ BOOKING : makes
    USER o|--o{ BOOKING : cancels
    USER ||--o{ IDEMPOTENCY_KEY : scopes
    USER ||--o{ AUDIT_LOG : acts
    SPORT ||--o{ VENUE : categorizes
    VENUE ||--o{ VENUE_IMAGE : shows
    VENUE ||--o{ VENUE_OPERATING_HOURS : schedules
    VENUE ||--o{ VENUE_AMENITY : offers
    AMENITY ||--o{ VENUE_AMENITY : classifies
    VENUE ||--o{ BOOKING_SLOT : publishes
    BOOKING_SLOT ||--o{ BOOKING : preserves-history
    BOOKING_SLOT ||--o| ACTIVE_SLOT_RESERVATION : holds
    BOOKING ||--o| ACTIVE_SLOT_RESERVATION : secures
    BOOKING ||--o{ IDEMPOTENCY_KEY : returns
```

The Prisma schema and SQL migrations supply foreign keys, composite indexes and uniqueness. MySQL checks enforce positive venue rates, valid time intervals and consistent cancellation timestamps and reasons. Money uses DECIMAL and amounts are calculated with the stored hourly rate and slot duration before rounding to two decimals. All timestamps are UTC and venue calendars use an IANA timezone. A booking stores contact and amount snapshots. The linked slot times and sport are protected once history exists. The venue name, address and lead image reflect the current venue record.

## Permissions

| Operation | Visitor | Customer | Administrator |
| --- | --- | --- | --- |
| Browse active venues and their public slot states | Yes | Yes | Yes |
| Create customer account | Yes | — | — |
| View or update own account and revoke sessions | — | Yes | Yes |
| Create, view or cancel own booking | — | Yes | — |
| View all bookings and cancel upcoming bookings | — | — | Yes |
| Manage venues, images, amenities and slots | — | — | Yes |
| View dashboard metrics and registered users | — | — | Yes |

Registration always creates a customer. Argon2id hashes passwords. A 15-minute issuer- and audience-bound JWT travels in the Authorization header and stays in client memory. The server verifies the JWT and the current database session and account role. The refresh cookie is HttpOnly and SameSite Strict, with Secure enabled over HTTPS. The API verifies Origin on session mutations. Refresh rotation locks a session family, consumes its current opaque token and stores the replacement hash. Presenting a consumed token revokes the family. Password changes and sign-out everywhere revoke all of the user's families. The browser coalesces refresh requests and coordinates cookie mutations with Web Locks where supported.

## Reservation transaction

1. Lock the customer row, then look up the user-scoped idempotency key. Return the existing booking for an exact retry.
2. Lock the venue row. Check its current status, look up the slot under that venue, and verify that it is future, unblocked and unreserved.
3. Calculate the amount, create the booking, insert the active reservation and persist the idempotency key in the same transaction. The reservation's primary key is the slot ID and a composite foreign key ties the booking to the same slot.
4. Commit together. Competing requests see the committed reservation and return HTTP 409. A failed write rolls back the transaction.
5. Cancellation acquires the same venue lock, checks the booking owner and deadline, marks the booking cancelled, removes its reservation and records cancellation metadata together. Admin mutations record an audit entry.

Slot management uses the same venue lock. A new or updated range conflicts when an existing slot starts before the new end and ends after the new start. Adjacent slots are allowed. Bulk generation is all-or-nothing. The MySQL unique index on venue and start time adds a separate safeguard against duplicate starts. All schedule mutations should use these application services because MySQL lacks a declarative constraint for arbitrary overlapping intervals.

## Decisions and limitations

- One venue represents one bookable resource. Separate courts at the same address can be separate venues.
- The demo uses Bengaluru, INR and the Asia/Kolkata timezone. The administrator can configure the timezone per venue. Admin date filtering on booking records uses UTC.
- Customer cancellation defaults to 60 minutes before the start. Administrators can cancel until the start. Completed status is derived from the slot end time. Slots are refreshed on focus and every 15 seconds while the detail screen is active.
- Payments are outside scope. Analytics report confirmed booking value.
- Uploaded image storage is outside scope. The venue editor manages ordered HTTPS image URLs, and demo photography is bundled locally.
- The current rate limiter is process-local. A multi-instance deployment needs a shared rate-limit store. Production operations should establish retention and purge schedules for expired refresh families, request keys and booking contact data.
- Availability search uses database text matching and indexed relational filters. For large catalogs, benchmark query plans and add full-text or geographic search if needed.
- Implementation order was schema and migrations, session and permission checks, scheduling and reservation services, customer and admin screens, then browser and database verification.
