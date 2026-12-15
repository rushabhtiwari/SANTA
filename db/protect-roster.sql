-- Apply once to the office game. Old deployments can still submit a whole
-- state document, so reject any update that drops a participant.
CREATE OR REPLACE FUNCTION santa_keep_roster() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.state->'people' IS NOT DISTINCT FROM NEW.state->'people' THEN
    RETURN NEW;
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(OLD.state->'people') AS p
    WHERE NOT COALESCE(NEW.state->'people', '[]'::jsonb) @>
      jsonb_build_array(jsonb_build_object('id', p->'id', 'name', p->'name'))
  ) THEN
    RAISE EXCEPTION 'Cannot remove a Secret Santa participant' USING ERRCODE = '23514';
  END IF;
  -- Earlier deployments allowed edits. Reject replacements even from those
  -- builds. A maintenance reset clears the wishlist property for everyone.
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(OLD.state->'people') AS prior
    JOIN jsonb_array_elements(NEW.state->'people') AS current_person
      ON prior->>'id' = current_person->>'id'
    WHERE prior ? 'wishlist' AND current_person ? 'wishlist'
      AND prior->'wishlist' IS DISTINCT FROM current_person->'wishlist'
  ) THEN
    RAISE EXCEPTION 'Saved wishlists cannot be replaced' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER santa_protect_office_roster
BEFORE UPDATE OF state ON santa_games
FOR EACH ROW WHEN (OLD.id IN ('office', 'office-host'))
EXECUTE FUNCTION santa_keep_roster();
