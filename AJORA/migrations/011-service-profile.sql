-- Teenindaja tegelik tööaeg teenusele koos ettevalmistuse ja koristamisega. NULL = sama mis aeg kliendile.
ALTER TABLE assignments ADD COLUMN work INTEGER CHECK(work BETWEEN 5 AND 960);
-- Kliendile öeldud lõpuaeg, kui see erineb kalendris kinni olevast ajast (end).
ALTER TABLE bookings ADD COLUMN clientEnd INTEGER;
PRAGMA user_version = 11;
