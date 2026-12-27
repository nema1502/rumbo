-- Con cada ganador, la lista con la que se lo anotó: su huella, a qué hora se cerró y cuántas personas tenía.
ALTER TABLE raffle_winners ADD COLUMN list_sha256 TEXT;
ALTER TABLE raffle_winners ADD COLUMN list_frozen_at TIMESTAMPTZ;
ALTER TABLE raffle_winners ADD COLUMN list_total INTEGER;

-- Quien ganó antes la recibe si se puede saber cuál es: la última que se cerró antes de anotarlo. Si después se borró, queda vacía.
UPDATE raffle_winners SET (list_sha256, list_frozen_at, list_total) = (
  SELECT l.sha256, l.frozen_at, l.total FROM raffle_lists l
  WHERE l.event_id = raffle_winners.event_id AND l.frozen_at <= raffle_winners.created_at
  ORDER BY l.frozen_at DESC LIMIT 1
);
