-- The phone's own choice (docs/redesign/WEB_REDESIGN_PLAN.md step 9b): the new
-- phone design or the classic look of before it, kept apart from the
-- computer's (ui_design). Phones start on the new design, as they are today.
ALTER TABLE users ADD COLUMN IF NOT EXISTS ui_phone_design VARCHAR(10) NOT NULL DEFAULT 'new';
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_ui_phone_design;
ALTER TABLE users ADD CONSTRAINT users_ui_phone_design CHECK (ui_phone_design IN ('classic', 'new'));
