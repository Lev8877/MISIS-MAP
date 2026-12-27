CREATE TRIGGER IF NOT EXISTS room_note_update
AFTER UPDATE ON room_notes
BEGIN
    INSERT INTO note_audit (note_id, action, old_title, new_title, old_text, new_text, old_priority, new_priority)
    VALUES (NEW.id, 'UPDATE', OLD.title, NEW.title, OLD.text, NEW.text, OLD.priority, NEW.priority);
END;
