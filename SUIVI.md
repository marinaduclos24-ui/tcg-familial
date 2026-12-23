# Suivi d'avancement

| Étape | Contenu | État |
| --- | --- | --- |
| 0 | Dépôt GitHub, projet Supabase | Terminée |
| 1 | Schéma de base, sécurité, comptes, connexion, navigation | Terminée |
| 2 | Catalogue, placeholders, composant carte | Terminée |
| 3 | Moteur de tirage et simulation | Terminée |
| 4 | Stock, régénération, ouverture atomique (005_ouverture.sql) | Terminée |
| 5 | Écran des boosters et animations (v0.3.0) | Terminée |
| 6 | Album (v0.4.0) | Terminée |
| 7 | Administration, mot de passe provisoire, installation, sauvegarde (v0.5.1) | Terminée |
| 8 | Refonte visuelle et nouveau booster animé (v0.6.0) | Livrée, à valider |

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

## Versionnage

X.Y.Z : X = version officielle, Y = grande fonctionnalité, Z = petit correctif.
0.1.0 (étape 1) · 0.2.0 (étape 2) · 0.3.0 (étape 5, boosters) · 0.4.0 (étape 6, album + toucher sur le booster).
Le numéro est défini dans `src/version.ts` (et `package.json`) et affiché discrètement sur la connexion et l'onglet Compte.

## Étape 6 — Album (livrée, v0.4.0)

- Grille de 3 cartes par ligne, tri par identifiant ; cartes non découvertes = dos de carte, même emplacement.
- Filtre catégories (défilement horizontal, « Toutes »), filtre rareté (bouton), recherche (loupe) limitée aux cartes découvertes ; filtres combinables.
- ×N en bas à droite des cartes découvertes ; badge NEW si 1 exemplaire et jamais consultée (`mark_card_seen`, 006_album.sql).
- Vue agrandie (fond flouté, fermeture par X / clic extérieur / Échap), message pour une carte non découverte.
- Progression : découvertes / total, %, barre, exemplaires possédés, détail par rareté. Seules les cartes actives comptent.
- Le booster s'ouvre aussi au simple toucher (téléphone).

## Étape 7 — Finitions (livrée, v0.5.0)

- « Mot de passe oublié » : aucun e-mail. Le lien sur la connexion renvoie vers l'administratrice, qui définit un mot de passe provisoire depuis la page Membres (`008_mot_de_passe.sql`) ; le membre le change ensuite dans Compte. Raison : l'envoi d'e-mails par défaut de Supabase n'écrit qu'aux membres de l'équipe du projet et les modèles ne sont pas modifiables sur un nouveau projet gratuit. Piste ultérieure : SMTP personnalisé (Brevo, Resend).
- Page `/admin/membres` (administratrice) : liste des membres (cartes, exemplaires, boosters, dernière connexion), suspendre/réautoriser, remise à zéro d'un membre (confirmation par saisie du nom), sauvegarde JSON téléchargeable. SQL : `007_admin.sql`.
- Ajout d'un membre : Supabase > Authentication > Users > Add user ; le profil et le stock sont créés automatiquement.
- Installation sur l'écran d'accueil : `manifest.webmanifest` + icônes (sans service worker, pour éviter d'afficher d'anciennes versions du site).
- Avant le lancement : remettre chaque membre à zéro (page Membres), vérifier le catalogue (page Contrôle du catalogue), télécharger une sauvegarde.

## Versions de correctifs

- 0.5.2 : œil pour afficher/masquer les mots de passe (connexion, changement de mot de passe) ; les cartes de la révélation passent aussi au simple toucher.
- 0.5.3 : guide « Installer l'application » (iPhone, Android, ordinateur) dans l'onglet Compte.

## Refonte visuelle (v0.6.0)

- Thème « observatoire céleste » : polices Cinzel (titres) et Nunito Sans (texte), hébergées dans `public/fonts/` (aucun appel à un site externe) ; or dégradé, panneaux translucides, boutons biseautés, poussière d'étoiles en fond, barre du bas avec lueur dorée.
- Connexion : emblème du portail, panneau à coins ornementés. Album : titre doré, barre de progression avec losange, halos violet (épique) et or (légendaire), ruban NEW.
- Booster entièrement dessiné par le navigateur (`src/components/BoosterStage.tsx`, image détourée `public/anim/pack.webp`) : plus de vidéo. Repos : flottement, swirl qui tourne, reflet qui éclaire la matière, étincelles. Ouverture : tremblement, fissure de haut en bas, déchirure en deux moitiés, éclats dorés, onde de choc, flash plein écran dont la couleur dépend de la meilleure rareté du booster (le serveur a déjà tiré les cartes : aucune règle modifiée).
- Si le serveur n'a pas encore répondu quand la déchirure doit commencer, l'animation attend (le booster continue de trembler).
- Les vidéos `booster_flottant.mp4`, `booster_ouverture.mp4` et `booster_poster.jpg` ne sont plus utilisées (suppression facultative dans GitHub).
- 0.6.1 : sons d'ouverture fabriqués par le navigateur (`src/sound.ts`) : montée en tension, craquement, grondement et carillon du flash qui s'enrichissent avec la rareté (nappe de voix et étincelles pour l'épique et le légendaire), petit carillon à l'apparition d'une carte épique/légendaire, souffle au passage d'une carte. Interrupteur « Sons » dans l'onglet Compte (mémorisé sur l'appareil).
- 0.6.2 : son de passage de carte retravaillé (frottement du carton puis léger claquement quand la suivante se pose, variation à chaque carte).
- 0.6.3 : onglet Compte, tous les boutons (sons, mot de passe, installation, membres, catalogue, déconnexion) ont le même gabarit.

## Version 0.7.0

- Animation du booster allégée pour les téléphones modestes : flash et rayons dessinés sur un canevas (plus d'éléments géants), reflet par simple déplacement, plus de flou ni de filtre animé, images préchargées, et mode léger automatique (moins d'effets) si l'appareil est lent, mémorisé sur l'appareil (clé `tcg-leger`).
- Compte : note « Comment ça marche ? », réglage « Récapitulatif après ouverture » (activé par défaut).
- Révélation : écran récapitulatif des 5 cartes (cartes NEW marquées) après la dernière carte, désactivable dans Compte.
- Album : puce « Nouvelles · N » qui n'affiche que les cartes jamais regardées (liste figée pendant la consultation).

## 0.8.0 — Finitions
- Album : la carte en zoom est en 3D (TiltCard) : on la saisit et on la fait tourner dans toutes les directions, recto/verso (dos de carte), un toucher la retourne. Reflet holographique sur les épiques (violet) et légendaires (arc-en-ciel) qui suit l'inclinaison.
- Point doré sur l'onglet Album tant qu'il reste des cartes jamais regardées (src/newCards.ts).
- Légendaire : ralenti juste avant le flash + battements de cœur (son « tension »).
- Écran de chargement avec l'emblème du portail (Splash + écran de démarrage dans index.html).
- Transitions entre onglets (glissement léger, selon le sens).

## 0.9.0 — Fusion de cartes (C-136 → C-137)
- Règle validée : fusion automatique à l'ouverture. Quand un booster donne un 2e exemplaire (ou plus) de C-136, le doublon est consommé (le joueur garde 1 C-136) et il reçoit C-137. C-137 n'est jamais tirée dans un booster (colonne `cards.fused_from`). Elle compte dans la progression ; elle ne sera PAS échangeable (à appliquer dans la V2 échanges). Les compteurs de garantie ne sont pas touchés.
- Serveur : `012_fusion.sql` (fonction `_grant_card`, ouverture modifiée, rattrapage des doublons existants, auto-test `selftest_fusion()`).
- Écran : après le doublon, la carte fusionnée apparaît avec l'étiquette « FUSION ! » ; le récapitulatif la montre aussi.

## 0.10.0 — Tenues multiples (Papijac)
- Une carte peut avoir plusieurs tenues (images) : Papijac (C-029) en a 5. Une seule découverte pour la progression (1/146).
- À chaque tirage de la carte : une tenue nouvelle d'abord (tant qu'il en reste), puis au hasard. Nouvelle tenue = badge NEW (« NOUVELLE TENUE » dans le booster) + point doré.
- Album : la dernière tenue obtenue s'affiche ; en zoom, une rangée de tenues permet de choisir celle qui s'affiche (les tenues non obtenues sont des dos de carte).
- Serveur : `013_tenues.sql` (tables card_variants / player_card_variants, auto-test `selftest_tenues()`).

## 0.10.1 — Correctif : agrandissement de carte dans l'album
- Cause : la fenêtre d'agrandissement était positionnée par rapport à la page animée (transition entre onglets) et non à l'écran : elle s'ouvrait tout en haut de l'album.
- Correctif : les fenêtres plein écran de l'album (agrandissement, filtre de rareté, progression) sont maintenant rendues directement dans la page (`<body>`), et la transition entre onglets ne laisse plus d'effet actif une fois terminée.
