-- Ettevõtte kontaktid ja andmekaitse lisainfo.
ALTER TABLE businesses ADD COLUMN phone TEXT NOT NULL DEFAULT '';
ALTER TABLE businesses ADD COLUMN email TEXT NOT NULL DEFAULT '';
ALTER TABLE businesses ADD COLUMN privacy TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN deleted INTEGER NOT NULL DEFAULT 0 CHECK(deleted IN (0,1));

-- Ühekordsed parooli lähtestamise lingid. Andmebaasis on ainult lingi räsi.
CREATE TABLE password_resets (tokenHash TEXT PRIMARY KEY, user INTEGER NOT NULL REFERENCES users ON DELETE CASCADE, expires INTEGER NOT NULL);

-- Kirjad, mis pole seotud kinnitatud broneeringuga: tühistamine, parool, laoseis.
CREATE TABLE outbox (
  id TEXT PRIMARY KEY, recipient TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL,
  nextAttempt INTEGER NOT NULL DEFAULT 0, firstAttempt INTEGER, finished INTEGER NOT NULL DEFAULT 0
);

-- Ruumid. Teenus ilma ruumideta ei vaja ruumi; muidu peab mõni neist vaba olema.
CREATE TABLE rooms (id INTEGER PRIMARY KEY, business INTEGER NOT NULL REFERENCES businesses, name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE service_rooms (service INTEGER NOT NULL REFERENCES services, room INTEGER NOT NULL REFERENCES rooms, PRIMARY KEY(service,room));
ALTER TABLE bookings ADD COLUMN room INTEGER REFERENCES rooms;
ALTER TABLE bookings ADD COLUMN visit TEXT CHECK(visit IN ('done','noshow'));

-- Maksed. Varem tasutuks märgitud broneering saab ühe makse broneeringu päevaga.
CREATE TABLE payments (
  id INTEGER PRIMARY KEY, booking INTEGER NOT NULL REFERENCES bookings ON DELETE CASCADE,
  cents INTEGER NOT NULL CHECK(cents > 0), method TEXT NOT NULL CHECK(method IN ('cash','card','transfer','other')), day TEXT NOT NULL
);
CREATE INDEX payments_booking ON payments(booking);
INSERT INTO payments(booking,cents,method,day) SELECT id,cents,'other',day FROM bookings WHERE paid=1 AND cents>0;

-- Tarnijad ja teenuse materjalikulu.
CREATE TABLE suppliers (
  id INTEGER PRIMARY KEY, business INTEGER NOT NULL REFERENCES businesses, name TEXT NOT NULL,
  contact TEXT NOT NULL DEFAULT '', email TEXT, phone TEXT NOT NULL DEFAULT '', UNIQUE(business,name)
);
INSERT INTO suppliers(business,name) SELECT DISTINCT business,supplier FROM products WHERE supplier<>'';
ALTER TABLE products ADD COLUMN supplierId INTEGER REFERENCES suppliers;
ALTER TABLE products ADD COLUMN active INTEGER NOT NULL DEFAULT 1;
ALTER TABLE products ADD COLUMN lowNotified INTEGER NOT NULL DEFAULT 0;
UPDATE products SET supplierId=(SELECT s.id FROM suppliers s WHERE s.business=products.business AND s.name=products.supplier);
CREATE TABLE service_products (
  service INTEGER NOT NULL REFERENCES services, product INTEGER NOT NULL REFERENCES products,
  quantity INTEGER NOT NULL CHECK(quantity > 0), PRIMARY KEY(service,product)
);
ALTER TABLE movements ADD COLUMN cost INTEGER;
ALTER TABLE movements ADD COLUMN booking INTEGER REFERENCES bookings;
PRAGMA user_version = 5;
