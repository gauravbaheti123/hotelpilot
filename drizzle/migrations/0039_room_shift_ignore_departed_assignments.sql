DO $migration$
DECLARE old_def text; new_def text;
BEGIN
  SELECT pg_get_functiondef('public.shift_room(uuid,uuid,numeric,text,text,uuid,text,date)'::regprocedure) INTO old_def;
  new_def := replace(old_def, 'FROM public.booking_rooms other', 'FROM public.booking_rooms other JOIN public.bookings other_booking ON other_booking.id = other.booking_id');
  new_def := replace(new_def, 'AND other.status IN (''active'', ''reserved'', ''checked_in'')', 'AND other.status IN (''active'', ''reserved'', ''checked_in'') AND other.actual_check_out IS NULL AND other_booking.status IN (''reserved'', ''checked_in'')');
  IF new_def = old_def OR position('other.actual_check_out IS NULL' in new_def) = 0 THEN RAISE EXCEPTION 'Room-shift definition did not match expected guard'; END IF;
  EXECUTE new_def;

  SELECT pg_get_functiondef('public.complete_checkout(uuid,boolean,text)'::regprocedure) INTO old_def;
  new_def := replace(old_def, 'SET actual_check_out = v_now', 'SET actual_check_out = v_now, status = CASE WHEN status IN (''active'', ''reserved'', ''checked_in'') THEN ''checked_out'' ELSE status END');
  IF new_def = old_def THEN RAISE EXCEPTION 'Checkout definition did not match expected assignment'; END IF;
  EXECUTE new_def;

  SELECT pg_get_functiondef('public.tg_booking_rooms_no_overlap()'::regprocedure) INTO old_def;
  new_def := replace(old_def, 'AND COALESCE(b.status, ''reserved'') NOT IN (''cancelled'',''checked_out'',''no_show'')', 'AND COALESCE(b.status, ''reserved'') NOT IN (''cancelled'',''checked_out'',''no_show'') AND br.actual_check_out IS NULL');
  IF new_def = old_def THEN RAISE EXCEPTION 'Overlap definition did not match expected guard'; END IF;
  EXECUTE new_def;

  SELECT pg_get_functiondef('public.owner_update_booking_room_details(uuid,uuid,uuid,date,date,text,timestamp with time zone,timestamp with time zone)'::regprocedure) INTO old_def;
  new_def := replace(old_def, 'AND COALESCE(br2.status, ''active'') <> ''shifted''', 'AND COALESCE(br2.status, ''active'') IN (''active'', ''reserved'', ''checked_in'') AND br2.actual_check_out IS NULL');
  IF new_def = old_def THEN RAISE EXCEPTION 'Owner room correction definition did not match expected guard'; END IF;
  EXECUTE new_def;

  SELECT pg_get_functiondef('public.available_rooms(uuid,date,date,uuid)'::regprocedure) INTO old_def;
  new_def := replace(old_def, 'AND b.status::text <> ''cancelled''', 'AND b.status IN (''reserved'', ''checked_in'') AND COALESCE(br.status, ''active'') IN (''active'', ''reserved'', ''checked_in'')');
  IF new_def = old_def THEN RAISE EXCEPTION 'Availability definition did not match expected guard'; END IF;
  EXECUTE new_def;
END
$migration$;