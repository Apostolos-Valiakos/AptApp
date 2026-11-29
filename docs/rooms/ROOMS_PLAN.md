# Rooms: plan

Status: **steps 1, 2, 4, 5 and 6 built** (not committed yet); step 3 dropped; 7 to decide. Branch: `pure_changes`.

**Changed by the owner (Nov 2026), replacing parts of §1, §4.2–4.3 and §5.2
below:** a room is always available while it's active; only an admin turning
it off in Settings makes it unavailable. Nothing counts who is in a room:
- no "free rooms" calculation, no "full" rooms, no `room_full` refusal (step 3
  dropped);
- the dialog's Room dropdown lists the active rooms (and a line's own room if
  it was turned off since), with how many people each takes, for information;
- a new line gets the **first active room** filled in; a line loaded from a
  booking keeps its room (or none); staff can change it;
- `capacity` stays in Settings, for information only.

## Progress

| Step | State | Where |
|---|---|---|
| 1. Rooms table, API, Settings → Rooms | done | `migrations/0029_rooms.sql`, `routes/rooms.js`, `views/settings/RoomsCard.vue`; tests `tests/server/rooms.test.mjs` (1–5), `tests/spec/rooms.spec.ts` (RM1) |
| 2. `room_id` on every line, no rule | done | both line INSERTs and `assertRoomsInShop` (`invalid_room`) in `domain/bookings.js`; the list's `room_id`/`room_name`/`room_color`, swap and deletion log in `routes/appointments.js`; paid lock compares the room; dialog load, repeat dialog, calendar card and hover card; tests `rooms.test.mjs` (6–10), `schedulerView.spec.ts` (CE-RM) |
| 4. Booking dialog: Room per line | done | the Room dropdown and "first active room" in `booking/bookingServices.vue` (reads `GET /api/v1/rooms`); test `rooms.spec.ts` (RM2) |
| 3. The server refuses a full room | **dropped**: rooms are always available while active | |
| 5. Calendar Rooms view | done | Staff / Rooms switch (`SchedulerToolbar.vue`, kept on the device); columns, card placement and `columnTarget` in `useCalendarData.ts`; drops change the room (`useCalendarMoves.ts`), drag rules, the empty-slot click and the card / column header in `useCalendarOptions.ts`; rooms loaded with the calendar (`stores/calendar.ts`, cached offline); a room change is listed in the move / save confirmation (`utils/appointmentChanges.ts`); tests `schedulerView.spec.ts` (RV1–RV5), `rooms.spec.ts` (RM2) |
| 6. Repeats, series, exports | done | repeats and series already copy the room (step 2); with no capacity, no "full date" handling is needed. The one export listing booking lines, the Bonus page's per-staff sheet, has a Room column (`routes/bonus.js` returns `room_name`; `BonusReportView.vue`); tests `exports.spec.ts` (EX3). Also: the hover card always shows the line's room ("Χωρίς δωμάτιο" when none; not for the sauna / hammam), and so does each line of its day list; test `notesAndPaid.spec.ts` (NP4) |
| 7. Waitlist and rooms | to decide (§8.1): with rooms always available it has nothing to check | |

How step 5 behaves, as built (owner's choices, Nov 2026): columns are the
active rooms (and any turned-off room a shown booking is in), then the sauna
and hammam in their own columns (they're still staff members with places),
then "No room". A card shows who does it where the Staff view shows the room.
Dropping a card in a room or "No room" changes only its room; a treatment
can't go into the sauna's column, and a sauna card only moves in time in its
own. Clicking a room's empty slot opens a new booking in that room (the
therapist is chosen in the dialog); a sauna slot books the sauna. Staff
shading (time off, breaks, hours not worked) isn't drawn over room columns.
The month view has no columns and ignores the switch.

Persons (decided Nov 2026): the "Άτομα" field was removed from the booking
dialog, sauna and hammam included. A new line is one person; older lines keep
the persons they were saved with. So for rooms, **one line = one person**: two
people in a double room are two lines. The capacity rule still reads
`persons` (old lines can have more), but nothing new sets it.


The shop's treatment rooms become part of every booking: each service line is
done in a room, a room takes a set number of people at once, and the app
proposes a free room when a booking is made.

## 1. Decisions (from the owner, Nov 2026)

| Question | Decision |
|---|---|
| Room per | **Service line.** Each line of a booking has its own room, like it has its own staff member and time (a massage in Room 2, then the sauna). |
| Choosing | **Proposed, can change.** The dialog fills in the first free room for each line; staff can pick another or none. A booking can be saved without a room. |
| Over capacity | **Refused.** A line can't be saved in a room that would then hold more people than its capacity at any moment. Pick another room or time. No override. |
| Which rooms a service can use | **Any room.** No service ↔ room links; only capacity matters. |
| Calendar | **Both:** the room's name on each booking card and hover card, **and** a "Rooms" view with one column per room. |
| Client portal / Android app | **Ignore rooms online.** Online bookings get no room; the front desk assigns one later. Free times offered online don't look at rooms. |
| Staff's usual room | **No.** Rooms follow what's free. |
| Sauna and hammam | **Later phase.** They keep working as today (staff members with places, `staff.capacity`) until rooms are proven; phase 2 moves them into rooms. |

What "capacity" counts: **people**, the same as the sauna today. A line for 2
persons (`appointment_services.persons`) takes 2 places; two separate lines in
the same room at the same time take one place each. A double treatment room
has capacity 2, a single room capacity 1.

## 2. What exists today, and what it means here

- **Shared places** (`staff.capacity > 1`, the ΣΑΟΥΝΑ and ΧΑΜΜΑΜ "staff
  members"): `assertCapacity` in `server/domain/bookings.js`, mirrored in
  `client/src/utils/capacity.ts`, both tested against
  `tests/shared/capacityCases.json`. Counting people at the peak moment
  (`peakPersons`) is exactly what rooms need: **reuse it, don't write a second
  one.**
- Sauna and hammam services find "their" staff member by name
  (`client/src/utils/placeStaff.ts`). Untouched in phase 1.
- A booking's lines are written in three places on the server:
  `createAppointmentSeries` (new bookings and series), `performSingleUpdate`
  (edits) and the swap route. All three carry every line field explicitly, so
  `room_id` has to be added to each.
- Lines are also built on the screens in several places: the booking dialog
  (`bookingServices.vue`), drag-and-drop (`useCalendarMoves.ts`, which resends
  the services), the repeat dialog, the waitlist's "book" and the offline
  overlay (`offline/overlay.ts`). Each must keep the line's room.
- The paid-booking lock (`checkPaidLock`) compares a booking's lines field by
  field: `room_id` joins that comparison (front desk can't move a paid
  booking's room).

## 3. Data (one migration)

`server/migrations/0029_rooms.sql`:

```sql
CREATE TABLE rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES shops(id),
  name varchar(100) NOT NULL,
  capacity integer NOT NULL DEFAULT 1 CHECK (capacity >= 1),
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  color varchar(20),
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX rooms_shop ON rooms (shop_id);

ALTER TABLE appointment_services ADD COLUMN room_id uuid REFERENCES rooms(id);
CREATE INDEX appointment_services_room_time ON appointment_services (room_id, start_time) WHERE room_id IS NOT NULL;
```

- A room is never deleted once used, only made inactive (`is_active = false`),
  so old bookings keep their room's name. One that was never used can be
  deleted.
- `room_id` is nullable: existing bookings, online bookings and time blocks
  have none.
- `deleted_appointments` (the deletion log) keeps a copy of the lines: add the
  room's name to what it stores.

## 4. Server

### 4.1 Rooms API (`server/routes/rooms.js`, new router)

| Route | Who | What |
|---|---|---|
| `GET /api/v1/rooms` | everyone signed in to the shop (not clients) | the shop's rooms, active first, by `sort_order` |
| `POST /api/v1/rooms` | admin, super admin | add |
| `PUT /api/v1/rooms/:id` | admin, super admin | rename, capacity, order, active, colour |
| `DELETE /api/v1/rooms/:id` | admin, super admin | only if no booking ever used it (409 `room_in_use` otherwise: make it inactive) |

Lowering a room's capacity below what's already booked in the future is
allowed but answered with the list of times now over, so the admin sees what
to move.

### 4.2 The rule (`server/domain/rooms.js`, new)

- `assertRoomCapacity(client, shopId, body, ownAppointmentId)`: for each line
  with a `room_id`, the people already in that room during the line's time
  (other bookings, not cancelled / no-show, plus this booking's other lines in
  the same room) plus this line's persons must not exceed the room's capacity.
  Otherwise **409 `room_full`** with the room, the time and how many are
  already there. No `allow_over_capacity` escape (decision: refuse).
  - Uses the same `peakPersons` as the sauna, moved to a small shared module
    (`server/domain/places.js`) so both rules count alike.
  - Like `assertCapacity`, lines that didn't change (same room, time, length,
    persons) aren't checked again, so saving notes on a booking that is
    somehow already over doesn't fail.
  - An inactive room is refused for new lines (`room_inactive`), kept on old ones.
  - The room must belong to the shop (`invalid_room` otherwise).
- Called by: `POST /appointments` (every line of every date of a series or
  repeat), `PUT /appointments/:id`, the swap route, and the offline replay
  (it goes through the same routes).
- A **series** or the **repeat dialog** creating many dates: a date whose room
  is full is refused as a whole (the transaction rolls back) with the date in
  the answer. The repeat dialog then shows which date and offers "no room" or
  another room for that date (see 5.4).
- Locking: two front-desk computers booking the last place at once. Take a
  `SELECT ... FOR UPDATE` on the room row(s) at the start of the check, so the
  second waits and then sees the first booking.
- `room_id` added to the INSERT/UPDATE of lines in `createAppointmentSeries`,
  `performSingleUpdate` and the swap route, and to `checkPaidLock`'s comparison.
- Client portal bookings (`sanitizeClientBookingPayload`): `room_id` always
  dropped (decision: ignore rooms online).

### 4.3 Proposing a room

`GET /api/v1/rooms/free?start=…&end=…&persons=…&exclude_appointment=…`:
the active rooms with room for that many people for the whole time, in
`sort_order`, each with how many places are left. The dialog asks once per line
when the line's time, length or persons change.

The proposal itself is the first room in the answer: plain and predictable.
(A smarter one, e.g. keeping a client in the same room across their lines, can
come later.)

### 4.4 Reading

- `GET /api/v1/appointments` (calendar): each line gains `room_id`, `room_name`.
- The waitlist's free times (`domain/waitlist.js`): **open question, see 8.**
- Reports: nothing in phase 1. A "room use" report (hours booked per room) can
  follow if wanted.

## 5. Screens

### 5.1 Settings → Rooms (`views/settings/RoomsCard.vue`, admins)
List with name, capacity, colour, order (drag), active switch; add / edit in a
small dialog; delete only when never used.

### 5.2 Booking dialog
- Each service row (`bookingServices.vue`) gets a **Room** dropdown next to
  the staff member: the free rooms for that row's time (from 4.3), each with
  "2 of 3 free"; full rooms are shown greyed and can't be picked; "No room" at
  the top.
- **Proposal:** a new row, or one whose time / length / persons changed, gets
  the first free room filled in, unless staff picked one by hand for that row
  (then it's kept, and flagged if it became full).
- A row's room that became full (someone else booked it meanwhile) shows red;
  saving then gets `room_full` from the server and the message says which room
  and time.
- The paid lock (already built) covers the room too.
- Time blocks have no room.

### 5.3 Calendar
- **Room on the card:** the room's name on each booking (a small label) and in
  the hover card, in the room's colour if it has one.
- **Rooms view:** a switch in the toolbar, Staff / Rooms. Rooms shows one
  column per active room (FullCalendar resources = rooms instead of staff),
  each booking line under its room; lines with no room in a last column "No
  room", so nothing disappears. Same day / week views.
  - Drag and drop in the Rooms view **changes the room** (and time), not the
    staff member; in the Staff view it changes staff and time and **keeps the
    room**. Either way the server's `room_full` refusal puts it back with the
    message.
  - The paid lock applies (front desk can't drag a paid booking).
- The offline overlay and cache carry `room_id` like any other line field.

### 5.4 Other places that build lines
| Place | What it does with the room |
|---|---|
| Repeat dialog | Copies the room to each date; a date where it's full gets the first free room instead, or none, shown before saving. |
| Recurring series | Same room every date; a full date refuses the series (4.2), the dialog says which. |
| Waitlist "book" | No room proposed in phase 1 unless 8 decides otherwise; staff can add one in the dialog. |
| Swap | Swaps the rooms too (the two bookings trade places), checked like any change. |
| Excel exports of bookings | A Room column. |

### 5.5 Client portal / Android app
Nothing changes: no room shown, none assigned (decision). The front desk
sees those bookings in the "No room" column of the Rooms view and assigns one.

## 6. Tests

- **Server** (`tests/server/rooms.test.mjs`, new database `rooms_test` and a
  port no other file uses):
  - CRUD and who may do it; delete refused once used.
  - Capacity: two singles in a 2-place room OK, a third refused; a 2-person
    line in a single room refused; overlapping vs back-to-back times; the
    booking's own other lines counted; unchanged lines not rechecked;
    cancelled / no-show not counted; inactive room refused for new lines.
  - Series and repeat with one full date refused, nothing saved.
  - Swap and drag (PUT) refused when the room is full.
  - Two bookings for the last place at the same moment: one wins.
  - Portal booking: a sent `room_id` is dropped.
  - Paid lock: front desk can't change a paid booking's room.
- **Shared rule:** extend `tests/shared/capacityCases.json` so the server and
  `utils/capacity.ts` stay in step for rooms too.
- **Screens** (`tests/spec/rooms.spec.ts`, IDs RM1…): settings card; the
  dialog proposes the first free room and keeps a hand-picked one; full rooms
  can't be picked; `room_full` message; calendar card label; Rooms view
  columns incl. "No room"; drag in Rooms view changes the room.

## 7. Order of work (each step one commit with its tests)

1. Migration + rooms API + Settings → Rooms.
2. `room_id` on lines end to end with **no rule yet**: saved, loaded, shown on
   the calendar card and hover card, kept by drag, repeat, series, swap,
   offline; dropped for portal bookings; in the paid lock.
3. The capacity rule on the server (`room_full`) + the shared people count.
4. Booking dialog: Room dropdown, free rooms, the proposal, the messages.
5. Calendar Rooms view (columns, "No room", drag changes the room).
6. Repeat dialog / series handling of full dates; exports.
7. (If decided in 8) waitlist free times consider rooms.

Steps 1–2 are safe to ship on their own (rooms become a label); 3–4 change
what can be saved and should ship together.

**Phase 2 (later): sauna and hammam into rooms.** Create rooms ΣΑΟΥΝΑ and
ΧΑΜΜΑΜ (capacity 5), move every past and future line that has those staff
members to the room (and to which staff member, if any?), switch
`placeStaff.ts` to rooms, retire `staff.capacity`, and re-check the bonus rules
that know about the sauna. Needs its own plan; the open point is what "staff"
such a line has once the room isn't a staff member.

## 8. Still to decide

1. **Waitlist free times:** should they also need a free room (so "bookable
   now" doesn't offer a time that would then be refused)? Suggestion: yes, but
   only "any room free", since the waitlist doesn't know the room.
2. **Rooms out of service** for a day (repairs): needed now, or later? (A small
   `room_closures` table, like staff leave.)
3. **Couples:** a couples massage today is two lines (two therapists). In a
   double room that's 2 people, which fits capacity 2. Anything special, e.g.
   both lines forced into the same room? Suggestion: the proposal puts lines of
   the same booking at the same time in the same room when it can.
4. **Opening hours:** rooms follow the shop's hours; nothing per room. OK?
5. **Existing future bookings** have no room. Leave them empty (the front desk
   fills them in from the Rooms view), or run a one-off "assign rooms" that
   proposes rooms for the next weeks?
