# Suivi d'avancement

| Étape | Contenu | État |
| --- | --- | --- |
| 0 | Dépôt GitHub, projet Supabase | Terminée |
| 1 | Schéma de base, sécurité, comptes, connexion, navigation | En cours |
| 2 | Catalogue, placeholders, composant carte | À faire |
| 3 | Moteur de tirage et simulation | À faire |
| 4 | Stock, régénération, ouverture atomique | À faire |
| 5 | Écran des boosters et animations | À faire |
| 6 | Album | À faire |
| 7 | Administration, finitions, sauvegardes | À faire |

## Décisions techniques

- Frontend : Vite + TypeScript + React, routage par `#` (compatible GitHub Pages).
- Opérations sensibles : fonctions Postgres dans Supabase (aucun calcul de tirage côté navigateur).
- La clé « publishable » de Supabase est publique par conception ; la sécurité repose sur les règles RLS.
