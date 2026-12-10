-- PostgREST cannot resolve overloaded RPCs reliably; keep only the new signatures.
drop function if exists public.create_trip(text, text, double precision, double precision, date, date, text, text, boolean, integer, uuid[], boolean);
drop function if exists public.publish_tentative_trip(uuid, boolean, integer, boolean, uuid[]);

revoke all on function public.create_trip(text, text, double precision, double precision, date, date, text, text, boolean, integer, uuid[], boolean, text) from public;
grant execute on function public.create_trip(text, text, double precision, double precision, date, date, text, text, boolean, integer, uuid[], boolean, text) to authenticated;

revoke all on function public.publish_tentative_trip(uuid, boolean, integer, boolean, uuid[], text) from public;
grant execute on function public.publish_tentative_trip(uuid, boolean, integer, boolean, uuid[], text) to authenticated;

revoke all on function public.set_trip_feed_visibility(uuid, text) from public;
grant execute on function public.set_trip_feed_visibility(uuid, text) to authenticated;
