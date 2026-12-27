CREATE TRIGGER IF NOT EXISTS room_note_insert
AFTER INSERT ON room_notes
BEGIN
    INSERT INTO note_audit (note_id, action, new_title, new_text, new_priority)
    VALUES (NEW.id, 'INSERT', NEW.title, NEW.text, NEW.priority);
END;
