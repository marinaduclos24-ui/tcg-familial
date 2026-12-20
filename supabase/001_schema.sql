-- =====================================================================
-- TCG FAMILIAL - Étape 1 : schéma de base, sécurité (RLS) et comptes
-- À exécuter UNE SEULE FOIS dans Supabase > SQL Editor.
-- Ce script ne contient aucun secret.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Référentiels (lecture seule pour les joueurs)
-- ---------------------------------------------------------------------

create table public.rarities (
  code             text primary key,
  rank             smallint not null unique,
  label            text not null,
  base_probability numeric(6,3) not null
                   check (base_probability >= 0 and base_probability <= 100)
);

create table public.categories (
  id         smallint generated always as identity primary key,
  name       text not null unique,
  sort_order smallint not null unique
);

create table public.attributes (
  id   smallint generated always as identity primary key,
  name text not null unique
);

-- Paramètres de jeu centralisés (rien n'est codé en dur ailleurs)
create table public.game_config (
  key         text primary key,
  value       numeric not null,
  description text not null
);

-- ---------------------------------------------------------------------
-- 2. Catalogue
-- ---------------------------------------------------------------------

create table public.cards (
  id          text primary key check (id ~ '^C-[0-9]{3}$'),
  name        text not null,
  category_id smallint not null references public.categories(id),
  rarity      text not null references public.rarities(code),
  description text,
  image_key   text,                      -- vide = placeholder
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

create index cards_rarity_active_idx on public.cards (rarity) where is_active;

create table public.card_attributes (
  card_id      text     not null references public.cards(id) on delete cascade,
  attribute_id smallint not null references public.attributes(id) on delete cascade,
  primary key (card_id, attribute_id)
);

-- ---------------------------------------------------------------------
-- 3. Joueurs et état de jeu
-- ---------------------------------------------------------------------

create table public.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  is_active    boolean not null default true,
  is_admin     boolean not null default false,
  created_at   timestamptz not null default now()
);

create table public.player_state (
  player_id        uuid primary key references public.profiles(id) on delete cascade,
  stock_ref        integer not null check (stock_ref >= 0),
  ref_time         timestamptz not null default now(),
  pity_rare        integer not null default 0 check (pity_rare >= 0),
  pity_epic        integer not null default 0 check (pity_epic >= 0),
  pity_legendary   integer not null default 0 check (pity_legendary >= 0),
  updated_at       timestamptz not null default now()
);

create table public.player_cards (
  player_id         uuid    not null references public.profiles(id) on delete cascade,
  card_id           text    not null references public.cards(id),
  quantity          integer not null check (quantity >= 1),
  first_obtained_at timestamptz not null default now(),
  seen              boolean not null default false,
  primary key (player_id, card_id)
);

-- ---------------------------------------------------------------------
-- 4. Ouvertures de boosters
-- ---------------------------------------------------------------------

create table public.booster_openings (
  id             uuid primary key default gen_random_uuid(),
  player_id      uuid not null references public.profiles(id) on delete cascade,
  request_id     uuid not null,
  opened_at      timestamptz not null default now(),
  revealed_count smallint not null default 0 check (revealed_count between 0 and 5),
  completed_at   timestamptz,
  unique (player_id, request_id)         -- protection contre les doubles demandes
);

-- Un joueur ne peut avoir qu'une seule ouverture non terminée à la fois
create unique index one_pending_opening_per_player
  on public.booster_openings (player_id) where completed_at is null;

create table public.booster_opening_cards (
  opening_id uuid     not null references public.booster_openings(id) on delete cascade,
  position   smallint not null check (position between 1 and 5),
  card_id    text     not null references public.cards(id),
  draw_mode  text     not null check (draw_mode in
             ('normal','soft_pity','guarantee_rare','guarantee_epic','guarantee_legendary')),
  primary key (opening_id, position)
);

-- ---------------------------------------------------------------------
-- 5. Données de départ : raretés et paramètres (spécification V1)
-- ---------------------------------------------------------------------

insert into public.rarities (code, rank, label, base_probability) values
  ('commune',    1, 'Commune',    85),
  ('rare',       2, 'Rare',       12),
  ('epique',     3, 'Épique',      2.7),
  ('legendaire', 4, 'Légendaire',  0.3);

insert into public.game_config (key, value, description) values
  ('cards_per_booster',        5,    'Nombre de cartes par booster'),
  ('regen_interval_minutes',   10,   'Un booster gagné toutes les N minutes'),
  ('stock_max',                10,   'Stock maximal de boosters'),
  ('initial_stock',            10,   'Stock de départ d''un nouveau joueur'),
  ('pity_rare_threshold',      10,   'Garantie Rare+ au plus tard au N-ième tirage'),
  ('pity_epic_threshold',      30,   'Garantie Épique+ au plus tard au N-ième tirage'),
  ('pity_legendary_threshold', 80,   'Garantie Légendaire au plus tard au N-ième tirage'),
  ('soft_pity_start',          65,   'Premier tirage soumis à la soft pity Légendaire'),
  ('soft_pity_start_rate',     5.3,  'Taux Légendaire (en %) au premier tirage de soft pity'),
  ('soft_pity_step',           5,    'Hausse du taux Légendaire (en points de %) par tirage suivant');

-- ---------------------------------------------------------------------
-- 6. Fonctions d'aide pour la sécurité
-- ---------------------------------------------------------------------

create function public.is_active_member()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.is_active
  );
$$;

create function public.is_admin()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.is_active and p.is_admin
  );
$$;

revoke all on function public.is_active_member() from public;
revoke all on function public.is_admin() from public;
grant execute on function public.is_active_member() to authenticated;
grant execute on function public.is_admin() to authenticated;

-- ---------------------------------------------------------------------
-- 7. Création automatique du profil et de l'état de jeu pour chaque compte
-- ---------------------------------------------------------------------

create function public.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_name  text;
  v_stock integer;
begin
  v_name := coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''),
                     split_part(new.email, '@', 1));
  select value::integer into v_stock from public.game_config where key = 'initial_stock';

  insert into public.profiles (id, display_name) values (new.id, v_name);
  insert into public.player_state (player_id, stock_ref, ref_time)
    values (new.id, coalesce(v_stock, 10), now());
  return new;
end;
$$;

revoke all on function public.handle_new_user() from public;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- 8. Sécurité : droits de base
--    Les joueurs ne peuvent QUE lire. Toute écriture passera par des
--    fonctions serveur (étapes suivantes). Les visiteurs non connectés
--    n'ont accès à rien.
-- ---------------------------------------------------------------------

revoke all on all tables in schema public from anon, authenticated;

grant select on
  public.rarities, public.categories, public.attributes, public.game_config,
  public.cards, public.card_attributes,
  public.profiles, public.player_state, public.player_cards,
  public.booster_openings, public.booster_opening_cards
to authenticated;

-- L'administratrice peut gérer le catalogue (les politiques RLS ci-dessous
-- limitent ces droits à son compte).
grant insert, update, delete on
  public.categories, public.attributes, public.cards, public.card_attributes
to authenticated;

-- ---------------------------------------------------------------------
-- 9. Sécurité : règles RLS (une ligne = qui peut voir / modifier quoi)
-- ---------------------------------------------------------------------

alter table public.rarities              enable row level security;
alter table public.categories            enable row level security;
alter table public.attributes            enable row level security;
alter table public.game_config           enable row level security;
alter table public.cards                 enable row level security;
alter table public.card_attributes       enable row level security;
alter table public.profiles              enable row level security;
alter table public.player_state          enable row level security;
alter table public.player_cards          enable row level security;
alter table public.booster_openings      enable row level security;
alter table public.booster_opening_cards enable row level security;

-- Référentiels et catalogue : lecture par les membres actifs
create policy "membres lisent raretes"     on public.rarities        for select to authenticated using (public.is_active_member());
create policy "membres lisent categories"  on public.categories      for select to authenticated using (public.is_active_member());
create policy "membres lisent attributs"   on public.attributes      for select to authenticated using (public.is_active_member());
create policy "membres lisent config"      on public.game_config     for select to authenticated using (public.is_active_member());
create policy "membres lisent cartes"      on public.cards           for select to authenticated using (public.is_active_member());
create policy "membres lisent attributs de cartes" on public.card_attributes for select to authenticated using (public.is_active_member());

-- Catalogue : écriture réservée à l'administratrice
create policy "admin gere categories"  on public.categories      for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin gere attributs"   on public.attributes      for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin gere cartes"      on public.cards           for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin gere attributs de cartes" on public.card_attributes for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Données personnelles : chacun ne voit que les siennes (l'admin voit les profils)
create policy "voir son profil"   on public.profiles     for select to authenticated using (id = auth.uid() or public.is_admin());
create policy "voir son etat"     on public.player_state for select to authenticated using (player_id = auth.uid() and public.is_active_member());
create policy "voir ses cartes"   on public.player_cards for select to authenticated using (player_id = auth.uid() and public.is_active_member());
create policy "voir ses ouvertures" on public.booster_openings for select to authenticated using (player_id = auth.uid() and public.is_active_member());
create policy "voir les cartes de ses ouvertures" on public.booster_opening_cards for select to authenticated
  using (
    public.is_active_member() and exists (
      select 1 from public.booster_openings o
      where o.id = opening_id and o.player_id = auth.uid()
    )
  );
