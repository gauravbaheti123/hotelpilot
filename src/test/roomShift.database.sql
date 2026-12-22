-- Read-only live-database regression cases for the departure-aware overlap rule.
WITH cases(label,segment_status,booking_status,departed,starts,ends,expected) AS (
 VALUES
 ('departed Room 103 guest does not block','active','checked_out',true,date '2026-12-22',date '2026-12-23',false),
 ('departed segment on an open split stay does not block','active','checked_in',true,date '2026-12-22',date '2026-12-23',false),
 ('closed booking with missing departure timestamp does not block','active','checked_out',false,date '2026-12-22',date '2026-12-23',false),
 ('cancelled booking does not block','active','cancelled',false,date '2026-12-22',date '2026-12-23',false),
 ('shifted history does not block','shifted','checked_in',false,date '2026-12-22',date '2026-12-23',false),
 ('real reservation still blocks','reserved','reserved',false,date '2026-12-22',date '2026-12-23',true),
 ('current guest still blocks','active','checked_in',false,date '2026-12-22',date '2026-12-23',true),
 ('nonoverlapping future reservation does not block','reserved','reserved',false,date '2026-12-23',date '2026-12-24',false)
), results AS (
 SELECT *, (segment_status IN ('active','reserved','checked_in') AND NOT departed
 AND booking_status IN ('reserved','checked_in')
 AND daterange(starts,ends,'[)') && daterange(date '2026-12-22',date '2026-12-23','[)')) AS actual FROM cases
)
SELECT label,expected,actual,actual=expected AS passed FROM results;