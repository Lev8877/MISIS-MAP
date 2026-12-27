CREATE OR REPLACE PROCEDURE set_note_priority(p_id INTEGER, p_priority INTEGER)
LANGUAGE plpgsql
AS $$
BEGIN
    IF p_priority IS NULL OR p_priority NOT BETWEEN 1 AND 5 THEN
        RAISE EXCEPTION 'Priority must be between 1 and 5' USING ERRCODE = '22023';
    END IF;
    UPDATE room_notes SET priority = p_priority WHERE id = p_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Note not found' USING ERRCODE = 'P0002';
    END IF;
END;
$$;
