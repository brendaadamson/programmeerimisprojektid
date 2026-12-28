-- Töötaja ruumid. Broneering saab ruumi automaatselt.
CREATE TABLE employee_rooms (employee INTEGER NOT NULL REFERENCES employees ON DELETE CASCADE, room INTEGER NOT NULL REFERENCES rooms ON DELETE CASCADE, PRIMARY KEY(employee,room));
-- daily = 1: ruumi kasutab ühel päeval üks töötaja. daily = 0: jagatakse kellaaegade kaupa.
ALTER TABLE rooms ADD COLUMN daily INTEGER NOT NULL DEFAULT 0 CHECK(daily IN (0,1));
UPDATE rooms SET daily=1;
PRAGMA user_version = 8;
