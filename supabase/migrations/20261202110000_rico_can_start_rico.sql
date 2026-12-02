-- Rico starts Rico on the Mac himself for an invoice research (rico-research.ts) and stops him after.
-- The launcher command's "by" allowed only people, so his start was refused and nothing started.
alter table public.app_rr_helper drop constraint if exists app_rr_helper_command_by_check;
alter table public.app_rr_helper add constraint app_rr_helper_command_by_check check (command_by is null or command_by in ('rozha', 'yunis', 'ahmad', 'telegram', 'rico'));
