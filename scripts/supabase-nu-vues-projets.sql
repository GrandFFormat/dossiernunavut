-- DossierNunavut : le compteur des projets de loi les plus consultés (17 déc. 2026).
-- À exécuter UNE FOIS dans le projet Supabase de DossierQuébec : SQL Editor → coller → Run.
-- Re-exécutable sans erreur. Aucune donnée sur la personne : un total par projet et par jour.
create table if not exists public.nu_vues_projets (
  bill_id bigint not null,
  jour date not null default current_date,
  vues integer not null default 0,
  primary key (bill_id, jour)
);
alter table public.nu_vues_projets enable row level security;
revoke all on public.nu_vues_projets from anon, authenticated;
grant select, insert, update, delete on public.nu_vues_projets to service_role;

-- +1 vue. Seuls les identifiants de projet du Nunavut passent (7e Assemblée :
-- 70xxxx, donc la tranche 700000-1999999, soit les Assemblées 7 à 19) selon la formule
-- législature × 100 000 + session × 1 000 + numéro. Un projet plafonne à 5 000 vues par jour.
-- Le projet de loi 1 de la 2e session de la 7e est 702001.
create or replace function public.nu_compter_vue(p_bill bigint)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_bill is null or p_bill < 700000 or p_bill > 1999999
     or (p_bill / 1000) % 100 not between 1 and 9 then
    return;
  end if;
  insert into public.nu_vues_projets (bill_id, jour, vues) values (p_bill, current_date, 1)
  on conflict (bill_id, jour) do update set vues = nu_vues_projets.vues + 1
  where nu_vues_projets.vues < 5000;
end;
$$;
revoke execute on function public.nu_compter_vue(bigint) from public;
grant execute on function public.nu_compter_vue(bigint) to anon, authenticated;

-- Les projets les plus consultés sur les p_jours derniers jours.
create or replace function public.nu_plus_consultes(p_jours integer default 30, p_limite integer default 10)
returns table (bill_id bigint, vues bigint)
language sql stable security definer set search_path = public as $$
  select bill_id, sum(vues)::bigint as vues
  from public.nu_vues_projets
  where jour > current_date - least(greatest(p_jours, 1), 365)
  group by bill_id
  order by sum(vues) desc, bill_id desc
  limit least(greatest(p_limite, 1), 50);
$$;
revoke execute on function public.nu_plus_consultes(integer, integer) from public;
grant execute on function public.nu_plus_consultes(integer, integer) to anon, authenticated;
