-- Security tidy from the 2026-11-29 database audit.
-- The three Ricotta Restaurant event trigger functions were still executable by PUBLIC (the
-- default for new functions). They only run as triggers, so nobody needs to call them; every
-- other public function is already service_role only. Can be run twice.
revoke all on function public.app_rr_helper_event() from public, anon, authenticated;
revoke all on function public.app_rr_receipt_event() from public, anon, authenticated;
revoke all on function public.app_rr_transfer_event() from public, anon, authenticated;
grant execute on function public.app_rr_helper_event() to service_role;
grant execute on function public.app_rr_receipt_event() to service_role;
grant execute on function public.app_rr_transfer_event() to service_role;
