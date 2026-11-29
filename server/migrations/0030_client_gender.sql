-- A client's gender ('female' / 'male'), required for new clients (on the
-- staff screens and at portal sign-up). Clients from before stay empty until
-- they're filled in (scripts/guess_genders.py, then scripts/import_genders.py
-- after a person has checked the guesses).
ALTER TABLE clients ADD COLUMN IF NOT EXISTS gender varchar(10)
  CHECK (gender IN ('female', 'male'));

-- The view the client list and export read: the same columns, gender last.
CREATE OR REPLACE VIEW public.active_clients AS
 SELECT clients.id,
    clients.first_name,
    clients.last_name,
    clients.email,
    clients.phone,
    clients.notes,
    clients.no_show_count,
    clients.total_sales,
    clients.shop_id,
    clients.custom_fields,
    clients.outstanding_balance,
    clients.ergotherapia,
    clients.physiotherapia,
    clients.logotherapia,
    clients.receive_emails,
    clients.date_of_birth,
    clients.is_deleted,
    clients.gender
   FROM public.clients
  WHERE (clients.is_deleted = false);
