CREATE TRIGGER IF NOT EXISTS room_note_delete
AFTER DELETE ON room_notes
BEGIN
    INSERT INTO note_audit (note_id, action, old_title, old_text, old_priority)
    VALUES (OLD.id, 'DELETE', OLD.title, OLD.text, OLD.priority);
END;
