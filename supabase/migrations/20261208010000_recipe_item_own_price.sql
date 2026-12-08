-- Own-price recipe items (2026-12-08): the item's extras (kept in category as x:{...}) now also hold how
-- the item is bought and what we pay, so the text can be longer than 60 characters.
alter table public.app_recipe_ingredients drop constraint if exists app_recipe_ingredients_category_len;
alter table public.app_recipe_ingredients add constraint app_recipe_ingredients_category_len check (length(category) <= 300);
