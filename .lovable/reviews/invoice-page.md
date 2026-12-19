# Proposed invoice search and page query

Not applied. This read-only query returns 50 rows, the exact matching count and summaries for the entire filtered result. It searches bill/booking number, guest name, phone, company and GSTIN; combines dates, status, payment mode and property; and sorts by created time then unique ID. Rooms are attached only to the 50 selected rows.

It runs with the signed-in caller’s existing table permissions, not privileged access. It preserves the Lodge numbered-bill restriction, the current Lodge banquet visibility exclusion, the existing Food/Laundry visibility, and their existing displayed balance conventions. It reads stored amounts without recalculating or changing bills, payments, invoice numbers or bookings.

The search currently uses literal substring matching for correctness. The trigram indexes in the separate review will support ILIKE searches on direct list pages; optimizing this joined query further requires measured query plans, not assuming those indexes accelerate position(). Before installing, validate this SELECT against live schema, test permissions as staff and verify page totals against direct aggregates. This approval is only for Task 1; it does not approve Task 2 recommendations.

```sql
-- PROPOSED ONLY. Read-only function; no billing writes or permission-policy changes.
CREATE OR REPLACE FUNCTION public.hp_invoice_list_page(
  _property_id uuid, _segment text DEFAULT 'lodge', _q text DEFAULT '',
  _status text DEFAULT '', _from date DEFAULT NULL, _to date DEFAULT NULL,
  _payment_mode text DEFAULT '', _audit boolean DEFAULT false, _page integer DEFAULT 1
) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public
AS $function$
WITH hidden_bookings AS MATERIALIZED (
  SELECT booking_id FROM public.banquet_visibility(_property_id) WHERE expired
), candidates AS NOT MATERIALIZED (
  SELECT f.id,f.booking_id,f.created_at,f.updated_at,f.settled_at,
    f.invoice_number AS number,f.status,f.gst_mode,f.total_amount,f.paid_amount,f.balance_amount,
    f.is_deleted,f.deleted_at,f.deleted_by,NULL::text AS segment,NULL::uuid AS room_id,
    NULL::uuid AS folio_id,false AS is_walkin,false AS is_complimentary,NULL::text AS complimentary_reason,
    f.guest_name,b.booking_number,g.name AS booking_guest_name,g.mobile,
    f.guest_company,f.guest_gstin,c.name AS company_name,c.gstin AS company_gstin,g.company,g.gst_number,
    'lodge'::text AS kind
  FROM public.folios f
  LEFT JOIN public.bookings b ON b.id=f.booking_id
  LEFT JOIN public.guests g ON g.id=b.guest_id
  LEFT JOIN public.billing_companies c ON c.id=coalesce(f.billing_company_id,b.billing_company_id)
  WHERE _segment='lodge' AND f.property_id=_property_id
    AND nullif(btrim(f.invoice_number),'') IS NOT NULL
    AND (_audit OR f.is_deleted=false)
    AND NOT EXISTS (SELECT 1 FROM hidden_bookings h WHERE h.booking_id=f.booking_id)
  UNION ALL
  SELECT s.id,s.booking_id,s.created_at,s.updated_at,s.settled_at,
    s.bill_number,s.status,NULL::text,s.total_amount,s.paid_amount,
    CASE WHEN s.is_complimentary OR (NOT s.is_walkin AND s.booking_id IS NOT NULL) THEN 0
      ELSE greatest(0,coalesce(s.total_amount,0)-coalesce(s.paid_amount,0)) END,
    false,NULL::timestamptz,NULL::uuid,s.segment,s.room_id,s.folio_id,s.is_walkin,
    s.is_complimentary,s.complimentary_reason,s.guest_name,b.booking_number,g.name,g.mobile,
    f.guest_company,f.guest_gstin,c.name,c.gstin,g.company,g.gst_number,s.segment
  FROM public.segment_bills s
  LEFT JOIN public.bookings b ON b.id=s.booking_id
  LEFT JOIN public.folios f ON f.id=s.folio_id
  LEFT JOIN public.guests g ON g.id=coalesce(s.guest_id,b.guest_id)
  LEFT JOIN public.billing_companies c ON c.id=coalesce(f.billing_company_id,b.billing_company_id)
  WHERE _segment IN ('food','laundry') AND s.property_id=_property_id AND s.segment=_segment
), matched AS NOT MATERIALIZED (
  SELECT c.* FROM candidates c
  WHERE (_status='' OR c.status=_status)
    AND (_from IS NULL OR c.created_at >= (_from::timestamp AT TIME ZONE 'Asia/Kolkata'))
    AND (_to IS NULL OR c.created_at < ((_to+1)::timestamp AT TIME ZONE 'Asia/Kolkata'))
    AND (_q='' OR position(lower(btrim(_q)) IN lower(coalesce(c.number,'')))>0
      OR position(lower(btrim(_q)) IN lower(coalesce(c.booking_number,'')))>0
      OR position(lower(btrim(_q)) IN lower(coalesce(c.guest_name,'')))>0
      OR position(lower(btrim(_q)) IN lower(coalesce(c.booking_guest_name,'')))>0
      OR position(lower(btrim(_q)) IN lower(coalesce(c.mobile,'')))>0
      OR position(lower(btrim(_q)) IN lower(coalesce(c.guest_company,'')))>0
      OR position(lower(btrim(_q)) IN lower(coalesce(c.guest_gstin,'')))>0
      OR position(lower(btrim(_q)) IN lower(coalesce(c.company_name,'')))>0
      OR position(lower(btrim(_q)) IN lower(coalesce(c.company_gstin,'')))>0
      OR position(lower(btrim(_q)) IN lower(coalesce(c.company,'')))>0
      OR position(lower(btrim(_q)) IN lower(coalesce(c.gst_number,'')))>0)
    AND (_payment_mode='' OR
      (c.kind='lodge' AND EXISTS (SELECT 1 FROM public.payments p WHERE p.folio_id=c.id
        AND NOT coalesce(p.is_wiped,false) AND p.mode=_payment_mode)) OR
      (c.kind<>'lodge' AND EXISTS (SELECT 1 FROM public.segment_bills s WHERE s.id=c.id AND s.payment_mode=_payment_mode)))
), totals AS (
  SELECT count(*) AS count,coalesce(sum(total_amount),0) AS billed,
    coalesce(sum(paid_amount),0) AS paid,coalesce(sum(balance_amount),0) AS balance FROM matched
), page_rows AS (
  SELECT * FROM matched ORDER BY created_at DESC,id DESC LIMIT 50
    OFFSET ((greatest(1,least(coalesce(_page,1),2147483647))-1)::bigint*50)
), enriched AS (
  SELECT p.created_at,p.id,
    jsonb_build_object('id',p.id,'invoice_number',p.number,'bill_number',p.number,'status',p.status,
      'gst_mode',p.gst_mode,'total_amount',p.total_amount,'paid_amount',p.paid_amount,
      'balance_amount',p.balance_amount,'created_at',p.created_at,'updated_at',p.updated_at,
      'settled_at',p.settled_at,'booking_id',p.booking_id,'is_deleted',p.is_deleted,
      'deleted_at',p.deleted_at,'deleted_by',p.deleted_by,'segment',p.segment,'room_id',p.room_id,
      'folio_id',p.folio_id,'is_walkin',p.is_walkin,'guest_name',p.guest_name,
      'is_complimentary',p.is_complimentary,'complimentary_reason',p.complimentary_reason,
      'bookings',CASE WHEN p.booking_id IS NULL THEN NULL ELSE jsonb_build_object(
        'booking_number',p.booking_number,'guests',jsonb_build_object('name',p.booking_guest_name),
        'booking_rooms',coalesce((SELECT jsonb_agg(jsonb_build_object('actual_check_out',br.actual_check_out,
          'rooms',jsonb_build_object('room_number',r.room_number)) ORDER BY br.id)
          FROM public.booking_rooms br LEFT JOIN public.rooms r ON r.id=br.room_id
          WHERE br.booking_id=p.booking_id),'[]'::jsonb)) END) AS row
  FROM page_rows p
)
SELECT jsonb_build_object('rows',coalesce((SELECT jsonb_agg(row ORDER BY created_at DESC,id DESC) FROM enriched),'[]'::jsonb),
  'total',t.count,'totals',jsonb_build_object('billed',t.billed,'paid',t.paid,'balance',t.balance)) FROM totals t;
$function$;
REVOKE ALL ON FUNCTION public.hp_invoice_list_page(uuid,text,text,text,date,date,text,boolean,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.hp_invoice_list_page(uuid,text,text,text,date,date,text,boolean,integer) TO authenticated;
```
