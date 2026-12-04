-- 0125: the Finance role exports the accounting file (cahier des charges V2 §19.1), so it must be
-- able to read it. The ledger was readable by administrators only, and the expense policy named a
-- permission ("finances.read") that does not exist. Read access only.
drop policy if exists finance_entries_finance_role_read on public.finance_entries;
create policy finance_entries_finance_role_read on public.finance_entries for select to authenticated
  using (public.has_permission('finances.manage'));

drop policy if exists operating_expenses_finance_role_read on public.operating_expenses;
create policy operating_expenses_finance_role_read on public.operating_expenses for select to authenticated
  using (public.has_permission('finances.manage'));
