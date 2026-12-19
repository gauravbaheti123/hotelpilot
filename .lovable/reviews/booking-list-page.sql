-- Read-only joined booking/event search. Existing RLS remains in force.
CREATE OR REPLACE FUNCTION public.hp_booking_list_page(
  _property_id uuid, _events boolean DEFAULT false, _q text DEFAULT '',
  _status text DEFAULT '', _page integer DEFAULT 1
) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public
AS $function$
WITH hidden AS MATERIALIZED (
 SELECT booking_id FROM public.banquet_visibility(_property_id) WHERE expired
), pattern AS (
 SELECT '%' || replace(replace(replace(btrim(coalesce(_q,'')),E'\\',E'\\\\'),'%',E'\\%'),'_',E'\\_') || '%' AS value
), matched AS MATERIALIZED (
 SELECT b.id,b.created_at,b.event_date,b.total_amount,b.advance_amount,b.balance_amount,
 CASE WHEN _events THEN
 jsonb_build_object('booking_id',b.id,'legacy_id',b.id,'property_id',b.property_id,
 'banquet_number',b.banquet_number,'booking_number',b.booking_number,'event_name',b.event_name,
 'function_type',coalesce(b.function_type,''),'event_date',b.event_date,'event_end_date',b.event_end_date,
 'start_time',b.start_time,'end_time',b.end_time,'pax',coalesce(b.pax,0),'hall_id',b.hall_id,
 'hall_name',coalesce(h.name,''),'guest_id',b.guest_id,'guest_name',g.name,'guest_mobile',g.mobile,
 'host_name',b.host_name,'host_mobile',b.host_mobile,'hall_charge',coalesce(b.hall_charge,0),
 'fb_charge',coalesce(b.fb_charge,0),'extra_charge',coalesce(b.extra_charge,0),
 'total_room_charges',coalesce(b.total_room_charges,0),'total_amount',coalesce(b.total_amount,0),
 'advance_amount',coalesce(b.advance_amount,0),'balance_amount',coalesce(b.balance_amount,0),
 'status',coalesce(b.event_status,b.status::text,'confirmed'))
 ELSE jsonb_build_object('id',b.id,'booking_number',b.booking_number,'status',b.status,
 'check_in',b.check_in,'check_out',b.check_out,'adults',b.adults,'children',b.children,
 'total_amount',b.total_amount,'balance_amount',b.balance_amount,
 'guests',CASE WHEN g.id IS NULL THEN NULL ELSE jsonb_build_object('name',g.name,'mobile',g.mobile) END)
 END AS row
 FROM public.bookings b
 LEFT JOIN public.guests g ON g.id=b.guest_id
 LEFT JOIN public.halls h ON h.id=b.hall_id
 LEFT JOIN public.billing_companies c ON c.id=b.billing_company_id
 CROSS JOIN pattern p
 WHERE b.property_id=_property_id
 AND (NOT _events OR b.booking_type='banquet')
 AND (_events OR NOT EXISTS(SELECT 1 FROM hidden WHERE hidden.booking_id=b.id))
 AND (coalesce(_status,'')='' OR CASE WHEN _events THEN coalesce(b.event_status,b.status::text) ELSE b.status::text END=_status)
 AND (btrim(coalesce(_q,''))='' OR b.booking_number ILIKE p.value ESCAPE E'\\'
 OR b.banquet_number ILIKE p.value ESCAPE E'\\' OR b.host_name ILIKE p.value ESCAPE E'\\'
 OR b.host_mobile ILIKE p.value ESCAPE E'\\' OR b.host_email ILIKE p.value ESCAPE E'\\'
 OR b.event_name ILIKE p.value ESCAPE E'\\' OR h.name ILIKE p.value ESCAPE E'\\'
 OR g.name ILIKE p.value ESCAPE E'\\' OR g.mobile ILIKE p.value ESCAPE E'\\'
 OR g.email ILIKE p.value ESCAPE E'\\' OR g.company ILIKE p.value ESCAPE E'\\'
 OR g.gst_number ILIKE p.value ESCAPE E'\\' OR c.name ILIKE p.value ESCAPE E'\\'
 OR c.gstin ILIKE p.value ESCAPE E'\\')
), page_rows AS (
 SELECT * FROM matched ORDER BY CASE WHEN _events THEN event_date END DESC NULLS FIRST,created_at DESC,id DESC
 LIMIT 50 OFFSET ((greatest(1,coalesce(_page,1))-1)::bigint*50)
)
SELECT jsonb_build_object('rows',coalesce((SELECT jsonb_agg(row ORDER BY CASE WHEN _events THEN event_date END DESC NULLS FIRST,created_at DESC,id DESC) FROM page_rows),'[]'::jsonb),
 'total',count(*),'totals',jsonb_build_object('billed',coalesce(sum(total_amount),0),'paid',coalesce(sum(advance_amount),0),'balance',coalesce(sum(balance_amount),0))) FROM matched;
$function$;
REVOKE ALL ON FUNCTION public.hp_booking_list_page(uuid,boolean,text,text,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.hp_booking_list_page(uuid,boolean,text,text,integer) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.hp_invoice_list_page(uuid,text,text,text,date,date,text,boolean,integer) FROM anon;
