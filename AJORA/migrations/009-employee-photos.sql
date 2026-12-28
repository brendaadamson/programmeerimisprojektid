-- Teenindaja foto. Veerg photo hoiab muutmise aega (NULL = fotot pole), pilt ise on eraldi tabelis.
ALTER TABLE employees ADD COLUMN photo INTEGER;
CREATE TABLE employee_photos (employee INTEGER PRIMARY KEY REFERENCES employees ON DELETE CASCADE, type TEXT NOT NULL, data BLOB NOT NULL);
PRAGMA user_version = 9;
