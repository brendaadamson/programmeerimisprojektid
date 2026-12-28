-- Kujundus: valitud värviteema ja logo. Logo on eraldi tabelis, et seda ei loetaks iga päringuga.
ALTER TABLE businesses ADD COLUMN theme TEXT NOT NULL DEFAULT 'kirss';
CREATE TABLE business_logos (business INTEGER PRIMARY KEY REFERENCES businesses ON DELETE CASCADE, type TEXT NOT NULL, data BLOB NOT NULL, updated INTEGER NOT NULL);

-- Kliendile arusaadavam teenuste valik ja broneeringu märkus.
ALTER TABLE services ADD COLUMN description TEXT NOT NULL DEFAULT '';
ALTER TABLE services ADD COLUMN category TEXT NOT NULL DEFAULT '';
ALTER TABLE employees ADD COLUMN title TEXT NOT NULL DEFAULT '';
ALTER TABLE bookings ADD COLUMN note TEXT NOT NULL DEFAULT '';
PRAGMA user_version = 6;
