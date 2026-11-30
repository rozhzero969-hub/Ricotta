-- 2026-11-30: a recipe item may be free (no stock item, no cost), like water. Items linked to a stock item
-- still take their cost from the last price paid; a free item adds nothing to a recipe's cost.
alter table public.app_recipe_ingredients alter column stock_item drop not null;
alter table public.app_recipe_ingredients drop constraint if exists app_recipe_ingredients_stock_item_check;
alter table public.app_recipe_ingredients add constraint app_recipe_ingredients_stock_item_check
  check (stock_item is null or length(stock_item) between 1 and 200);
