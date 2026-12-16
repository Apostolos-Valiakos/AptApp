-- The way of paying chosen for each service and product of a booking when it
-- is paid in full (the payment step's per-item list). An item is found by what
-- it is and which of its kind it is (the 2nd "Sauna" of the booking), since
-- saving a booking writes its items again with new ids. Kept in its own table
-- so it never changes a booking's version.
CREATE TABLE IF NOT EXISTS appointment_item_methods (
  appointment_id UUID NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('service', 'product')),
  item_id UUID NOT NULL,
  occurrence INT NOT NULL,
  method TEXT NOT NULL CHECK (method IN ('cash', 'card', 'bank-transfer')),
  PRIMARY KEY (appointment_id, kind, item_id, occurrence)
);

-- As in 0011, with two changes:
--  * A booking paid in full whose items have a chosen way: each such item
--    belongs to that way, as long as the booking has money paid that way (a
--    payment moved to another way since makes the choice stale). Only the
--    rest of each way's money is matched to the other items as before.
--  * Money that matches no set of items: cash is taken from the products
--    first, then the cheapest services; other ways from the cheapest services
--    first, then the products. So a product paid in cash no longer hides the
--    service paid by card.
CREATE OR REPLACE FUNCTION refresh_service_payments(appt UUID) RETURNS void AS $$
DECLARE
  ids INTEGER[] := '{}';
  prices NUMERIC[] := '{}';
  owner TEXT[] := '{}';
  chosen TEXT[] := '{}';
  methods TEXT[] := '{}';
  amounts NUMERIC[] := '{}';
  leftover NUMERIC[] := '{}';
  hid_cash NUMERIC[];
  hid_card NUMERIC[];
  hid_both NUMERIC[];
  visible NUMERIC[];
  cash_order INTEGER[];
  other_order INTEGER[];
  take_order INTEGER[];
  n INT;
  m INT;
  k INT;
  mask INT;
  bit INT;
  total NUMERIC;
  found INT;
  take NUMERIC;
  left_over NUMERIC;
  paid_total NUMERIC;
  use_chosen BOOLEAN;
  sets TEXT[][] := ARRAY[ARRAY['cash', ''], ARRAY['card', ''], ARRAY['cash', 'card']];
  set_no INT;
  touched TEXT;
  r RECORD;
BEGIN
  DELETE FROM appointment_service_payments WHERE appointment_id = appt;
  IF appt IS NULL OR NOT EXISTS (SELECT 1 FROM appointments WHERE id = appt) THEN RETURN; END IF;

  -- The items: each service, then each product sold with the booking (a product
  -- has no id here; it can match a payment but has nothing to store).
  FOR r IN
    SELECT x.id, x.price, aim.method
    FROM (
      SELECT aps.id, aps.service_id, ROUND(COALESCE(aps.price_override, s.price, 0), 2) AS price,
             aps.start_time,
             ROW_NUMBER() OVER (PARTITION BY aps.service_id ORDER BY aps.start_time, aps.id) AS occurrence
      FROM appointment_services aps LEFT JOIN services s ON s.id = aps.service_id
      WHERE aps.appointment_id = appt
    ) x
    LEFT JOIN appointment_item_methods aim
      ON aim.appointment_id = appt AND aim.kind = 'service' AND aim.item_id = x.service_id AND aim.occurrence = x.occurrence
    ORDER BY x.start_time, x.id
  LOOP
    ids := ids || r.id; prices := prices || r.price::NUMERIC; owner := owner || NULL::TEXT; chosen := chosen || r.method::TEXT;
  END LOOP;
  FOR r IN
    SELECT x.price, aim.method
    FROM (
      SELECT ps.inventory_id, ROUND(ps.total_price, 2) AS price, ps.sale_date, ps.id,
             ROW_NUMBER() OVER (PARTITION BY ps.inventory_id ORDER BY ps.sale_date, ps.id) AS occurrence
      FROM product_sales ps WHERE ps.appointment_id = appt
    ) x
    LEFT JOIN appointment_item_methods aim
      ON aim.appointment_id = appt AND aim.kind = 'product' AND aim.item_id = x.inventory_id AND aim.occurrence = x.occurrence
    ORDER BY x.sale_date, x.id
  LOOP
    ids := ids || NULL::INTEGER; prices := prices || r.price::NUMERIC; owner := owner || NULL::TEXT; chosen := chosen || r.method::TEXT;
  END LOOP;
  n := COALESCE(array_length(ids, 1), 0);
  IF n = 0 THEN RETURN; END IF;

  -- What each way of paying covered, biggest first.
  FOR r IN
    SELECT CASE WHEN t.payment_method = 'gift-card' AND gc.purchase_payment_method = 'cash' THEN 'cash'
                ELSE COALESCE(t.payment_method, 'other') END AS method,
           ROUND(SUM(t.amount), 2) AS amount
    FROM transactions t LEFT JOIN gift_cards gc ON gc.id = t.gift_card_id
    WHERE t.appointment_id = appt
    GROUP BY 1 HAVING ROUND(SUM(t.amount), 2) > 0
    ORDER BY 2 DESC, 1
  LOOP
    methods := methods || r.method::TEXT; amounts := amounts || r.amount::NUMERIC;
  END LOOP;
  IF COALESCE(array_length(methods, 1), 0) = 0 THEN RETURN; END IF;

  -- 0. The chosen ways, when the booking is paid in full and each chosen way
  -- still has money on it. Their items are taken out of what's left to match.
  SELECT COALESCE(SUM(a), 0) INTO paid_total FROM unnest(amounts) a;
  SELECT COALESCE(SUM(p), 0) INTO total FROM unnest(prices) p;
  use_chosen := paid_total >= total - 0.01
    AND EXISTS (SELECT 1 FROM unnest(chosen) c WHERE c IS NOT NULL)
    AND NOT EXISTS (SELECT 1 FROM unnest(chosen) c WHERE c IS NOT NULL AND NOT (c = ANY(methods)));
  IF use_chosen THEN
    FOR bit IN 1..n LOOP
      IF chosen[bit] IS NOT NULL THEN
        owner[bit] := chosen[bit];
        FOR m IN 1..array_length(methods, 1) LOOP
          IF methods[m] = chosen[bit] THEN amounts[m] := GREATEST(0, amounts[m] - prices[bit]); END IF;
        END LOOP;
      END IF;
    END LOOP;
  END IF;

  -- 1. Exact matches: each way takes the first set of still-free items adding
  -- up to it. A booking has a handful of items, so trying every set is quick.
  FOR m IN 1..array_length(methods, 1) LOOP
    found := NULL;
    IF amounts[m] > 0 THEN
      FOR mask IN 1..((1 << n) - 1) LOOP
        total := 0;
        FOR bit IN 1..n LOOP
          IF (mask & (1 << (bit - 1))) <> 0 THEN
            IF owner[bit] IS NOT NULL THEN total := NULL; EXIT; END IF;
            total := total + prices[bit];
          END IF;
        END LOOP;
        IF total IS NOT NULL AND ABS(total - amounts[m]) < 0.01 THEN found := mask; EXIT; END IF;
      END LOOP;
    END IF;
    IF found IS NULL THEN
      leftover := leftover || amounts[m];
    ELSE
      leftover := leftover || 0::NUMERIC;
      FOR bit IN 1..n LOOP
        IF (found & (1 << (bit - 1))) <> 0 THEN owner[bit] := methods[m]; END IF;
      END LOOP;
    END IF;
  END LOOP;

  -- 2. For each filter (cash, card, both): an owned item of a hidden way is
  -- hidden whole; a hidden way's unmatched money is taken from the free items,
  -- cash from the products first, other ways from the cheapest services first.
  SELECT array_agg(i ORDER BY (ids[i] IS NOT NULL), prices[i], i) INTO cash_order
  FROM generate_subscripts(prices, 1) i WHERE owner[i] IS NULL;
  SELECT array_agg(i ORDER BY (ids[i] IS NULL), prices[i], i) INTO other_order
  FROM generate_subscripts(prices, 1) i WHERE owner[i] IS NULL;
  hid_cash := array_fill(0::NUMERIC, ARRAY[n]);
  hid_card := array_fill(0::NUMERIC, ARRAY[n]);
  hid_both := array_fill(0::NUMERIC, ARRAY[n]);
  FOR set_no IN 1..3 LOOP
    visible := prices;
    FOR bit IN 1..n LOOP
      IF owner[bit] IS NOT NULL AND (owner[bit] = sets[set_no][1] OR owner[bit] = sets[set_no][2]) THEN
        visible[bit] := 0;
      END IF;
    END LOOP;
    FOR m IN 1..array_length(methods, 1) LOOP
      IF leftover[m] > 0 AND (methods[m] = sets[set_no][1] OR methods[m] = sets[set_no][2]) THEN
        left_over := leftover[m];
        take_order := CASE WHEN methods[m] = 'cash' THEN cash_order ELSE other_order END;
        FOR k IN 1..COALESCE(array_length(take_order, 1), 0) LOOP
          EXIT WHEN left_over <= 0;
          take := LEAST(left_over, visible[take_order[k]]);
          visible[take_order[k]] := visible[take_order[k]] - take;
          left_over := left_over - take;
        END LOOP;
      END IF;
    END LOOP;
    FOR bit IN 1..n LOOP
      IF set_no = 1 THEN hid_cash[bit] := prices[bit] - visible[bit];
      ELSIF set_no = 2 THEN hid_card[bit] := prices[bit] - visible[bit];
      ELSE hid_both[bit] := prices[bit] - visible[bit]; END IF;
    END LOOP;
  END LOOP;

  -- Ways that matched nothing, for display ("cash,card").
  SELECT string_agg(methods[i], ',' ORDER BY methods[i]) INTO touched
  FROM generate_subscripts(methods, 1) i WHERE leftover[i] > 0;

  FOR bit IN 1..n LOOP
    IF ids[bit] IS NOT NULL THEN
      INSERT INTO appointment_service_payments
        (appointment_service_id, appointment_id, paid_with, hidden_cash, hidden_card, hidden_both)
      VALUES (ids[bit], appt, COALESCE(owner[bit], touched), hid_cash[bit], hid_card[bit], hid_both[bit]);
    END IF;
  END LOOP;
END $$ LANGUAGE plpgsql;

-- Every paid booking again, by the new rules.
SELECT refresh_service_payments(id) FROM appointments
WHERE id IN (SELECT DISTINCT appointment_id FROM transactions WHERE appointment_id IS NOT NULL);
