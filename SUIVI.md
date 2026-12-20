# Suivi d'avancement

| Étape | Contenu | État |
| --- | --- | --- |
| 0 | Dépôt GitHub, projet Supabase | Terminée |
| 1 | Schéma de base, sécurité, comptes, connexion, navigation | Terminée |
| 2 | Catalogue, placeholders, composant carte | Terminée |
| 3 | Moteur de tirage et simulation | Terminée |
| 4 | Stock, régénération, ouverture atomique (005_ouverture.sql) | Terminée |
| 5 | Écran des boosters et animations | Livrée, à valider |
| 6 | Album | À faire |
| 7 | Administration, finitions, sauvegardes | À faire |

## Décisions techniques

- Frontend : Vite + TypeScript + React, routage par `#` (compatible GitHub Pages).
- Opérations sensibles : fonctions Postgres dans Supabase (aucun calcul de tirage côté navigateur).
- La clé « publishable » de Supabase est publique par conception ; la sécurité repose sur les règles RLS.

## Étape 2 — Catalogue (livrée)

- `002_catalogue.sql` : 11 catégories (ordre du document maître), 4 attributs, 147 cartes. Relançable sans risque.
- `003_images.sql` : crée le bucket public « cartes » et relie les 60 cartes illustrées à leur image.
- Images : Supabase Storage uniquement (jamais GitHub). Fichiers `<clé>.webp` (grande) et `t-<clé>.webp` (miniature).
- Règle de cadrage : les cartes sont calées sur les lignes du cadre, jamais sur les ornements qui dépassent.
  Toile commune 877x1280, corps de carte 845x1184 décalé de (16, 48).
- Cartes sans illustration : cadre de remplacement par rareté + nom/catégorie écrits par l'application.
- Page `/admin/catalogue` (administratrice) et bouton « Changer mon mot de passe » (onglet Compte).

## Étape 5 — Écran des boosters (livrée)

- Compteur « Boosters x/10 » et « Prochain mm:ss » (jusqu'au prochain booster, de 10:00 à 00:00 ; masqué quand le stock est plein). Heure de référence = serveur.
- Booster : vidéo en boucle puis vidéo d'ouverture (muettes, `public/anim/`), fond noir rendu transparent (mix-blend-mode: screen). Ouverture : clic (ordinateur) ou glissement du doigt (téléphone).
- Appel serveur `open_booster(request_id)` lancé en même temps que la vidéo ; même demande rejouée = aucun double débit.
- Révélation : 5 cartes empilées, glisser la carte du dessus (ou clic sur ordinateur) ; progression enregistrée via `mark_revealed`; reprise automatique à la première carte non révélée (`get_pending_opening`).
- Badge NEW affiché selon `is_new` (1er exemplaire).
- Décor provisoire : fond_d_ouverture (`public/anim/fond.jpg`).
