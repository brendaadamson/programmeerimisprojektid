-- Teenindaja oma hinnakiri. NULL tähendab, et kehtib teenuse üldine kestus või hind.
ALTER TABLE assignments ADD COLUMN minutes INTEGER CHECK(minutes BETWEEN 5 AND 720);
ALTER TABLE assignments ADD COLUMN cents INTEGER CHECK(cents >= 0);
CREATE TABLE employee_addons (
  employee INTEGER NOT NULL REFERENCES employees ON DELETE CASCADE, addon INTEGER NOT NULL REFERENCES addons ON DELETE CASCADE,
  minutes INTEGER CHECK(minutes BETWEEN 0 AND 240), cents INTEGER CHECK(cents >= 0), PRIMARY KEY(employee,addon)
);
-- Kustutatud teenus, millel on broneeringuid, jääb ajaloo jaoks andmebaasi, aga kaob kõigist nimekirjadest.
ALTER TABLE services ADD COLUMN deleted INTEGER NOT NULL DEFAULT 0 CHECK(deleted IN (0,1));
PRAGMA user_version = 10;
