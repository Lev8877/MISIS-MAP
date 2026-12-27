SELECT f.number AS floor, COUNT(r.id) AS objects,
       COUNT(DISTINCT r.room_type_id) AS types,
       COALESCE(SUM(r.capacity), 0) AS capacity
FROM floors f
LEFT JOIN rooms r ON r.floor_id = f.id
WHERE f.building = :building
GROUP BY f.id, f.number
ORDER BY f.number;
