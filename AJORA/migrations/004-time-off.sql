ALTER TABLE businesses ADD COLUMN closeOnHolidays INTEGER NOT NULL DEFAULT 0 CHECK(closeOnHolidays IN (0,1));

-- employee IS NULL tähendab, et suletud on kogu ettevõte.
CREATE TABLE time_off (
  id INTEGER PRIMARY KEY,
  business INTEGER NOT NULL REFERENCES businesses ON DELETE CASCADE,
  employee INTEGER REFERENCES employees ON DELETE CASCADE,
  firstDay TEXT NOT NULL,
  lastDay TEXT NOT NULL CHECK(lastDay >= firstDay)
);
CREATE INDEX time_off_days ON time_off(business, firstDay, lastDay);

CREATE TABLE breaks (
  employee INTEGER NOT NULL REFERENCES employees ON DELETE CASCADE,
  weekday INTEGER NOT NULL CHECK(weekday BETWEEN 0 AND 6),
  start INTEGER NOT NULL CHECK(start BETWEEN 0 AND 1439),
  end INTEGER NOT NULL CHECK(end BETWEEN 1 AND 1440 AND end > start),
  PRIMARY KEY(employee, weekday)
);
PRAGMA user_version = 4;
