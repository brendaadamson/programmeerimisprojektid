-- Kas kliendid saavad inimese juurde ise veebis broneerida. Meeskond saab aegu lisada alati.
ALTER TABLE employees ADD COLUMN online INTEGER NOT NULL DEFAULT 1 CHECK(online IN (0,1));

-- Teenuste järjekord ja märge, kas hind on määratud (0 = „Hind täpsustamisel“).
ALTER TABLE services ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
ALTER TABLE services ADD COLUMN priced INTEGER NOT NULL DEFAULT 1 CHECK(priced IN (0,1));
ALTER TABLE bookings ADD COLUMN priced INTEGER NOT NULL DEFAULT 1 CHECK(priced IN (0,1));
UPDATE services SET position=id;

-- Teenuse lisavalikud. Broneeringusse salvestatakse valiku koopia, et hilisem muudatus vanu aegu ei muudaks.
CREATE TABLE addons (
  id INTEGER PRIMARY KEY, business INTEGER NOT NULL REFERENCES businesses, name TEXT NOT NULL,
  minutes INTEGER NOT NULL DEFAULT 0 CHECK(minutes BETWEEN 0 AND 240), cents INTEGER CHECK(cents >= 0), active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE service_addons (service INTEGER NOT NULL REFERENCES services, addon INTEGER NOT NULL REFERENCES addons, PRIMARY KEY(service,addon));
CREATE TABLE booking_addons (id INTEGER PRIMARY KEY, booking INTEGER NOT NULL REFERENCES bookings ON DELETE CASCADE, name TEXT NOT NULL, minutes INTEGER NOT NULL, cents INTEGER);
CREATE INDEX booking_addons_booking ON booking_addons(booking);
PRAGMA user_version = 7;
