CREATE OR REPLACE FUNCTION audit_room_note()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        INSERT INTO note_audit (note_id, action, new_title, new_text, new_priority)
        VALUES (NEW.id, TG_OP, NEW.title, NEW.text, NEW.priority);
    ELSIF TG_OP = 'UPDATE' THEN
        INSERT INTO note_audit (note_id, action, old_title, new_title, old_text, new_text, old_priority, new_priority)
        VALUES (NEW.id, TG_OP, OLD.title, NEW.title, OLD.text, NEW.text, OLD.priority, NEW.priority);
    ELSE
        INSERT INTO note_audit (note_id, action, old_title, old_text, old_priority)
        VALUES (OLD.id, TG_OP, OLD.title, OLD.text, OLD.priority);
    END IF;
    RETURN NULL;
END;
$$;
