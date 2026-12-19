CREATE OR REPLACE FUNCTION public.hp_person_name(_value text) RETURNS text LANGUAGE plpgsql IMMUTABLE STRICT SET search_path=public AS $$
DECLARE words text[]; word text; parts text[]; part text; result text[] := ARRAY[]::text[]; formatted text[]; i integer; j integer;
BEGIN
 words := regexp_split_to_array(btrim(regexp_replace(_value, '[[:space:]]+', ' ', 'g')), ' ');
 FOR i IN 1..coalesce(array_length(words,1),0) LOOP
  word := lower(words[i]);
  IF i > 1 AND word IN ('bin','de','van','al') THEN result := array_append(result,word); CONTINUE; END IF;
  parts := string_to_array(word,'-'); formatted := ARRAY[]::text[];
  FOR j IN 1..coalesce(array_length(parts,1),0) LOOP
   part := parts[j];
   IF part ~ '^([[:alpha:]]\.)+[[:alpha:]]?\.?$' THEN part := upper(part);
   ELSIF part ~ '^mc[[:alpha:]]{2,}$' THEN part := 'Mc' || initcap(substring(part from 3));
   ELSIF part ~ '^mac[[:alpha:]]{3,}$' THEN part := 'Mac' || initcap(substring(part from 4));
   ELSE part := initcap(part); END IF;
   formatted := array_append(formatted,part);
  END LOOP;
  result := array_append(result,array_to_string(formatted,'-'));
 END LOOP;
 RETURN array_to_string(result,' ');
END $$;
CREATE OR REPLACE FUNCTION public.hp_normalize_person_columns() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE column_name text; before_value text; next_value text; new_json jsonb := to_jsonb(NEW); old_json jsonb;
BEGIN
 IF TG_OP='UPDATE' THEN old_json := to_jsonb(OLD); END IF;
 FOREACH column_name IN ARRAY TG_ARGV LOOP
  before_value := new_json ->> column_name;
  IF TG_OP='INSERT' OR before_value IS DISTINCT FROM (old_json ->> column_name) THEN
   next_value := public.hp_person_name(before_value);
   new_json := jsonb_set(new_json,ARRAY[column_name],coalesce(to_jsonb(next_value),'null'::jsonb));
  END IF;
 END LOOP;
 NEW := jsonb_populate_record(NEW,new_json); RETURN NEW;
END $$;
CREATE TRIGGER hp_guests_person_name BEFORE INSERT OR UPDATE OF name ON public.guests FOR EACH ROW EXECUTE FUNCTION public.hp_normalize_person_columns('name');
CREATE TRIGGER hp_bookings_person_name BEFORE INSERT OR UPDATE OF host_name ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.hp_normalize_person_columns('host_name');
CREATE TRIGGER hp_staff_person_name BEFORE INSERT OR UPDATE OF name ON public.staff FOR EACH ROW EXECUTE FUNCTION public.hp_normalize_person_columns('name');
CREATE TRIGGER hp_profiles_person_name BEFORE INSERT OR UPDATE OF name,display_name ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.hp_normalize_person_columns('name','display_name');
CREATE TRIGGER hp_event_room_person_name BEFORE INSERT OR UPDATE OF guest_name ON public.event_room_blocks FOR EACH ROW EXECUTE FUNCTION public.hp_normalize_person_columns('guest_name');
REVOKE ALL ON FUNCTION public.hp_person_name(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.hp_person_name(text) TO authenticated;
REVOKE ALL ON FUNCTION public.hp_normalize_person_columns() FROM PUBLIC;