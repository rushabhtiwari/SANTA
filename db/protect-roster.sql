-- Apply once to the office game. Old deployments can still submit a whole
-- state document, so reject any update that drops a participant.
CREATE OR REPLACE FUNCTION santa_keep_roster() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(OLD.state->'people') AS p
    WHERE NOT COALESCE(NEW.state->'people', '[]'::jsonb) @>
      jsonb_build_array(jsonb_build_object('id', p->'id', 'name', p->'name'))
  ) THEN
    RAISE EXCEPTION 'Cannot remove a Secret Santa participant' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER santa_protect_office_roster
BEFORE UPDATE OF state ON santa_games
FOR EACH ROW WHEN (OLD.id IN ('office', 'office-host'))
EXECUTE FUNCTION santa_keep_roster();
