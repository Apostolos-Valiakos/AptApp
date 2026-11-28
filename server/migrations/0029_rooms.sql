-- Rooms (docs/rooms/ROOMS_PLAN.md): the shop's treatment rooms, each taking a
-- number of people at once, and the room each booking line is done in.
-- A room that was used is never deleted, only made inactive, so old bookings
-- keep its name. Bookings made before rooms, online ones and time blocks have
-- no room (room_id NULL).
CREATE TABLE IF NOT EXISTS rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES shops(id),
  name varchar(100) NOT NULL,
  capacity integer NOT NULL DEFAULT 1 CHECK (capacity >= 1),
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  color varchar(20),
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rooms_shop ON rooms (shop_id, sort_order);

ALTER TABLE appointment_services ADD COLUMN IF NOT EXISTS room_id uuid REFERENCES rooms(id);
CREATE INDEX IF NOT EXISTS appointment_services_room_time
  ON appointment_services (room_id, start_time) WHERE room_id IS NOT NULL;
