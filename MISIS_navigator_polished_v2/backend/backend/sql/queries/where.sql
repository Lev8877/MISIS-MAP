SELECT r.id, r.number, r.name, f.number AS floor, t.name AS type
FROM rooms r, floors f, room_types t
WHERE r.floor_id = f.id
  AND r.room_type_id = t.id
  AND f.building = :building
  AND f.number = :floor
  AND t.category = :category
ORDER BY r.number;
