SELECT r.id, r.number, r.name, r.capacity
FROM rooms r
WHERE r.floor_id IN (
    SELECT f.id FROM floors f
    WHERE f.building = :building AND f.number = :floor
)
ORDER BY r.number;
