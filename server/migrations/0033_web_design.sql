-- The computer redesign (docs/redesign/WEB_REDESIGN_PLAN.md): each user picks
-- the new design or the classic one (classic until they switch), and each shop
-- puts its menu on top (as before) or on the left side, for both designs.
ALTER TABLE users ADD COLUMN IF NOT EXISTS ui_design VARCHAR(10) NOT NULL DEFAULT 'classic';
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_ui_design;
ALTER TABLE users ADD CONSTRAINT users_ui_design CHECK (ui_design IN ('classic', 'new'));
ALTER TABLE shops ADD COLUMN IF NOT EXISTS nav_layout VARCHAR(10) NOT NULL DEFAULT 'top';
ALTER TABLE shops DROP CONSTRAINT IF EXISTS shops_nav_layout;
ALTER TABLE shops ADD CONSTRAINT shops_nav_layout CHECK (nav_layout IN ('top', 'side'));
