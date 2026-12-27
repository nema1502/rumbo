-- No se puede deducir la lista de los ganadores anteriores: se podía reemplazar o borrar.
ALTER TABLE raffle_winners ADD COLUMN list_sha256 TEXT;
ALTER TABLE raffle_winners ADD COLUMN list_frozen_at TIMESTAMPTZ;
ALTER TABLE raffle_winners ADD COLUMN list_total INTEGER;
