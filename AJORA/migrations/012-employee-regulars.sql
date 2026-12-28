-- Püsiklient on nüüd kindla teenindaja püsiklient, mitte kogu ettevõtte oma.
CREATE TABLE employee_regulars (
  employee INTEGER NOT NULL REFERENCES employees ON DELETE CASCADE, client INTEGER NOT NULL REFERENCES users ON DELETE CASCADE, PRIMARY KEY(employee,client)
);
CREATE INDEX employee_regulars_client ON employee_regulars(client);
-- Senised püsikliendid lähevad nende teenindajate juurde, kelle juures nad on käinud.
INSERT INTO employee_regulars SELECT DISTINCT b.employee, r.user FROM regular_clients r JOIN bookings b ON b.client=r.user AND b.status='confirmed';
-- Broneeringuta püsiklient läheb omaniku enda juurde või esimese aktiivse teenindaja juurde, et märge ei kaoks.
INSERT OR IGNORE INTO employee_regulars
  SELECT COALESCE((SELECT o.employee FROM users o WHERE o.business=u.business AND o.role='owner' AND o.employee IS NOT NULL LIMIT 1), (SELECT MIN(id) FROM employees WHERE business=u.business AND active=1)) AS person, u.id
  FROM regular_clients r JOIN users u ON u.id=r.user
  WHERE person IS NOT NULL AND NOT EXISTS (SELECT 1 FROM employee_regulars er WHERE er.client=u.id);
DELETE FROM regular_clients;
PRAGMA user_version = 12;
