SELECT r.id, r.number, r.name, f.number AS floor, t.name AS type
FROM rooms r
JOIN floors f ON r.floor_id = f.id
JOIN room_types t ON r.room_type_id = t.id
WHERE f.building = :building AND f.number = :floor
ORDER BY r.number;
