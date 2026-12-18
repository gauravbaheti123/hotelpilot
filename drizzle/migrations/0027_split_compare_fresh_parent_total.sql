DO $migration$
DECLARE
  definition text;
  anchor text := '  -- 0) Conservation: every live line of the original must reach the new bills.';
BEGIN
  SELECT pg_get_functiondef('public.split_folio_bill(uuid,jsonb)'::regprocedure) INTO definition;
  IF position(anchor IN definition) = 0 THEN
    RAISE EXCEPTION 'Split function conservation anchor not found; no changes applied';
  END IF;
  IF position('-- Refresh the locked original before comparing split totals.' IN definition) > 0 THEN
    RETURN;
  END IF;
  definition := replace(definition, anchor,
    E'  -- Refresh the locked original before comparing split totals.\n'
    || E'  -- Permission and bill-state checks above remain unchanged.\n'
    || E'  PERFORM public.recompute_folio_totals(_folio_id);\n'
    || E'  SELECT * INTO v_parent FROM public.folios WHERE id = _folio_id FOR UPDATE;\n\n'
    || anchor);
  EXECUTE definition;
END
$migration$;