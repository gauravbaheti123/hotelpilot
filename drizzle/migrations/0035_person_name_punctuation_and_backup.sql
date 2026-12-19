CREATE OR REPLACE FUNCTION public.hp_person_name(_value text) RETURNS text LANGUAGE plpgsql IMMUTABLE STRICT SET search_path=public AS $$
DECLARE words text[]; word text; parts text[]; part text; result text[]:=ARRAY[]::text[]; formatted text[]; i integer; j integer; k integer; letter text; previous text; fragment text; prefix text;
BEGIN
 words:=regexp_split_to_array(btrim(regexp_replace(_value,'[[:space:]]+',' ','g')),' ');
 FOR i IN 1..coalesce(array_length(words,1),0) LOOP
  word:=lower(words[i]);
  IF i>1 AND word IN ('bin','de','van','al') THEN result:=array_append(result,word); CONTINUE; END IF;
  parts:=string_to_array(word,'-'); formatted:=ARRAY[]::text[];
  FOR j IN 1..coalesce(array_length(parts,1),0) LOOP
   part:=parts[j];
   IF part ~ '^([[:alpha:]]\.)+[[:alpha:]]?\.?$' THEN part:=upper(part);
   ELSE
    prefix:='';
    IF part ~ '^mc[[:alpha:]]{2,}$' THEN prefix:='Mc'; part:=substring(part from 3);
    ELSIF part ~ '^mac[[:alpha:]]{3,}$' THEN prefix:='Mac'; part:=substring(part from 4); END IF;
    fragment:=''; previous:='';
    FOR k IN 1..length(part) LOOP
     letter:=substring(part from k for 1);
     IF letter ~ '[[:alpha:]]' AND (k=1 OR previous !~ '[[:alnum:]]') THEN fragment:=fragment||upper(letter); ELSE fragment:=fragment||letter; END IF;
     previous:=letter;
    END LOOP;
    part:=prefix||fragment;
   END IF;
   formatted:=array_append(formatted,part);
  END LOOP;
  result:=array_append(result,array_to_string(formatted,'-'));
 END LOOP;
 RETURN array_to_string(result,' ');
END $$;
CREATE TABLE public.hp_person_name_backups (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 batch_id uuid NOT NULL,
 source_table text NOT NULL CHECK(source_table IN ('guests','bookings')),
 record_id uuid NOT NULL,
 column_name text NOT NULL CHECK(column_name IN ('name','host_name')),
 old_value text,
 new_value text,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(batch_id,source_table,record_id,column_name)
);
CREATE INDEX hp_person_name_backup_record ON public.hp_person_name_backups(source_table,record_id);
GRANT SELECT ON public.hp_person_name_backups TO authenticated;
GRANT ALL ON public.hp_person_name_backups TO service_role;
ALTER TABLE public.hp_person_name_backups ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners can inspect name backups" ON public.hp_person_name_backups FOR SELECT TO authenticated USING(public.is_owner_or_super(auth.uid()));