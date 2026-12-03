# PowerPlatform Operator — état du projet

Dernier audit : 2026-12-03

## Source de vérité

Ce fichier suit les décisions, priorités et audits du chantier. La [roadmap](docs/ROADMAP.md) décrit les phases et leurs jalons ; le [README](README.md) décrit le comportement et l'état du code. Les détails d'environnement restent hors du dépôt.

## État actuel

- Branche de travail : `feature/3-5-confidentiality`.
- Phase active : 3.5, gestion complète d'une solution Power Platform.
- T1 (cartographie des types) est indiqué comme validé dans la roadmap.
- T3 (lecture des composants et des tables) est implémenté et fusionné. Une vérification live en lecture seule a confirmé les tables personnalisées et standard et l'inspection de leur schéma; les détails d'environnement ne sont pas conservés ici.
- T4 (apps, webresources, vues, optionsets, rôles, bots et arbre Power Pages) est implémenté; les tests et le smoke test live READ passent. Pour l'app model-driven testée, Dataverse a retourné un sitemap XML nul; le contenu du sitemap n'est donc pas validé.
- T5 à T7 ne sont pas commencés. Aucune écriture live, publication ou opération Git distante n'a été effectuée.
- La tranche doit être terminée et vérifiée avant toute publication.

## Prochaine tranche

1. Préparer T5 (gestion des composants, publication et écritures) selon ses garde-fous WRITE/CRITICAL et ses tests négatifs.
2. Traiter les points de confidentialité de l'audit ci-dessous avant toute publication.

## Audit du 2026-12-02

- Branche `feature/3-5-confidentiality` : modifications locales préexistantes conservées ; aucune publication ni opération live.
- Confidentialité : des références identifiantes au projet pilote subsistent dans des fichiers versionnés, notamment dans des commentaires, messages, scripts et tests. La tranche n'est pas prête à être publiée ; inventorier et neutraliser ces références sans casser les commandes ni les fixtures, puis refaire le scan. Le scan par motifs ne prouve pas l'absence d'autres données sensibles ; l'historique Git n'a pas été audité.
- Limite de l'audit : un second scan a parcouru par erreur un répertoire local de solution et le premier a inclus un fichier de fixtures généré. Ne pas répéter ces lectures ; exclure explicitement les données locales et fichiers générés des prochains scans.
- Validation locale : `npm run check` réussi ; `npm run lint` réussi avec 47 avertissements ; `npm test` réussi (41 fichiers, 251 tests). `git diff --check` réussi. Ces résultats ne remplacent pas la preuve live de T3.
- CI : le dernier workflow Gates observé sur `develop` était vert ; aucun run n'a été trouvé pour la branche courante. La CI ne valide donc pas les modifications locales non publiées.

## Suite de l'audit du 2026-12-02 — confidentialité

- Des exemples, commentaires, messages et tests ont été neutralisés. La suite live dédiée et ses points d'entrée ont été renommés ; les scripts de compilation Dataverse utilisent désormais une référence fictive par défaut.
- Le scan ciblé des textes versionnés et non ignorés, hors fichiers générés, dépendances, sorties et binaires, ne retrouve les marqueurs recherchés que dans `.gitignore`. Ces règles ont été conservées pour ne pas exposer les données locales ignorées. Un scan par motifs ne prouve pas l'absence d'autres références.
- Blocages avant publication : des identifiants fonctionnels liés au pilote restent dans la configuration et les régressions live ainsi que dans la catégorisation des flows. Leur neutralisation sans casser le comportement exige une décision sur la configuration et une validation adaptée. Le bundle de fixtures versionné et l'historique Git restent hors de l'audit : ils ne sont pas déclarés propres.
- Limite de méthode : un sous-agent a affiché par erreur des extraits d'un bundle généré malgré son exclusion. Ne pas répéter cette lecture ; aucune modification du bundle n'a été effectuée dans cette tranche.
- Validation locale : suite de tests, vérification de types et lint réussis ; lint avec 47 avertissements. La régression MCP hors ligne et la vérification syntaxique Bash ont réussi. PowerShell n'est pas disponible localement : son wrapper a été contrôlé statiquement, pas exécuté.
- Aucun accès live, commit ou publication. Les gates locales ne prouvent ni la confidentialité complète ni le fonctionnement live de la suite renommée.

## Décision du 2026-12-02 — identifiants configurables

- `SOLUTION_ID` et `TEST_FLOW_ID` sont chargés depuis les variables du processus ou, à défaut, depuis `.env`. Le modèle `.env.example` ne contient aucune valeur ; `.env` est ignoré par Git. Les autres variables, notamment les confirmations d'écriture, ne sont pas chargées depuis `.env`.
- `TEST_FLOW_ID` absent ou invalide bloque l'indexation et l'analyse d'impact. Le flow configuré est `TEST` ; les autres sont `UNKNOWN` et restent inclus dans l'impact. Les anciennes catégories en cache sont recalculées à partir de la configuration courante.
- La régression code-first exige `CONFIRM_WRITE=YES` dans l'environnement du processus avant tout accès live. Les wrappers et les régressions vérifient les identifiants avant leurs effets.
- Le workflow live référence les secrets GitHub `SOLUTION_ID` et `TEST_FLOW_ID`, mais ces secrets ne sont pas encore configurés. Leurs valeurs doivent être renseignées dans un environnement autorisé ; aucun identifiant réel n'a été transmis par cet audit.
- Point CI préexistant à arbitrer avant tout test d'écriture : l'input déclaré est `confirm`, tandis que la condition du job code-first utilise `include_code_first`. Ce job ne reçoit pas non plus `CONFIRM_WRITE=YES`. Aucun changement n'a été fait pour activer des écritures live.
- Vérifications locales : 318 tests, typecheck, lint (47 avertissements), régressions de classification et MCP hors ligne, et syntaxe Bash réussis. PowerShell n'a pas été exécuté. Aucun test live ni publication.
- La confidentialité complète reste à vérifier : règles `.gitignore`, bundle de fixtures versionné et historique Git sont hors de ce périmètre. La configuration et le comportement live restent à valider après renseignement des valeurs.

## Revue du 2026-12-02 — suite de la confidentialité

- Les secrets GitHub `SOLUTION_ID` et `TEST_FLOW_ID` existent ; leurs valeurs ne sont pas vérifiables par cet audit. Aucun workflow CI n'a été trouvé pour la branche courante.
- Vérifications locales renouvelées : 318 tests, typecheck, lint (47 avertissements), régressions MCP et classification hors ligne réussis.
- Revue : `brick:list` échoue sans `DATAVERSE_URL` alors qu'il est local. Le runner associe désormais le flow de test configurable à une référence de régression qui utilisait auparavant un autre flow ; ses rapports contiennent les identifiants. La suite live conserve une référence de 46 flows propre au pilote : sa généralisation nécessite un arbitrage sur les références attendues.
- Confidentialité : le scan ciblé retrouve des marqueurs dans trois règles `.gitignore` et dans 14 chemins textuels de l'historique. Il exclut les fichiers générés, notamment le bundle versionné, et ne suffit pas à démontrer l'absence d'autres références. La publication reste bloquée dans l'attente de l'arbitrage et de la correction.
- Aucun accès live, commit ou publication. Le flow désigné doit être confirmé jetable avant toute régression qui écrit dessus.

## Corrections du 2026-12-02 — revue de confidentialité

- `brick:list` et les autres commandes CLI locales ciblées n'exigent plus `DATAVERSE_URL` ; l'affichage de l'environnement reste présent lorsqu'il est configuré. Vérification réelle de `brick:list` dans un répertoire isolé, sans URL.
- Les runners masquent les identifiants dans leurs rapports et sorties ; leurs sous-commandes ne sont pas affichées et les erreurs indiquent la gate et le code de sortie. Les autres artefacts produits par ces sous-commandes ne sont pas déclarés assainis.
- Les anciennes mesures du flow ne sont plus supposées applicables au flow de test. `REGRESSION_BASELINE_JSON` fournit une référence explicite pour les mesures du flow et du workspace : absence `MISSING`, format invalide ou divergence `FAIL`. Aucune mesure live n'a été inventée ni validée ici.
- La suite live conserve une référence minimale de 46 flows sans plafond et examine tous les flows ; des tests hors ligne vérifient 45, 46, 47 et 53 flows ainsi que les erreurs dans un flow supplémentaire.
- Vérifications locales : 383 tests réussis, 41 ignorés faute de PowerShell disponible ; typecheck, lint (47 avertissements), régressions MCP et classification hors ligne, vérification syntaxique Bash et `git diff --check` réussis. Les tests PowerShell et la validation live restent à effectuer.
- Le dépôt est public et des références persistent dans l'historique. Aucune réécriture ni publication n'a été faite : une purge des branches et références distantes nécessite un plan distinct, et le bundle de fixtures versionné reste hors audit.
- Limite de méthode : une recherche dans la documentation a également parcouru par erreur une documentation locale à exclure. Ne pas répéter cette recherche sur les fichiers ignorés ou générés.

## Plan de purge historique du 2026-12-02 — abandonné

- **Intention :** retirer les références identifiantes autorisées du code et de l'historique publié, sans exposer leurs valeurs dans les rapports. Révoquer ou renouveler tout secret compromis indépendamment de la purge.
- **Périmètre constaté :** dépôt public, 56 branches distantes, trois tags, `main` protégée, aucune PR ouverte ni fork déclaré au moment du contrôle. Les 56 références distantes locales correspondent alors à GitHub. Les filtres GitHub retournent 61 PR fermées et 60 PR fusionnées ; le nombre effectivement affecté par la réécriture reste à déterminer. Aucune CI n'a été trouvée pour cette branche.
- **Vérification préparatoire :** le motif de référence fourni dans la conversation apparaît dans les sources textuelles sélectionnées de 279 des 354 commits accessibles localement ; aucune erreur de recherche. Ce contrôle exclut notamment les données ignorées, la documentation, les fixtures et les fichiers générés ; il ne constitue pas un inventaire exhaustif des données à retirer.
- **Préparation et impacts :** préserver les modifications locales et les données ignorées sans les publier ; définir un inventaire ciblé des références et des remplacements, sans journaliser leurs valeurs. Préparer la réécriture avec `git-filter-repo` 2.47 ou supérieur, option `--sensitive-data-removal`, dans une copie isolée autorisée ; vérifier toutes les branches et tous les tags concernés, les changements fonctionnels et les gates avant toute publication. Les identifiants de commits changeront ; liens, signatures et clones existants peuvent être affectés. Le nettoyage des références GitHub peut supprimer les diffs des PR fermées.
- **Limites et validation :** les recherches excluent explicitement les données locales ignorées, dépendances, sorties et fichiers générés ; le bundle de fixtures versionné demeure non audité et ne peut pas être déclaré propre. Le remplacement des références distantes, toute adaptation de protection de branche et la suppression éventuelle de copies exigent un accord explicite après présentation du résultat de préparation. Une purge ne peut pas supprimer les copies déjà téléchargées. Le nettoyage des références spéciales et caches relève de GitHub Support, uniquement pour les données sensibles éligibles : voir sa [procédure](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository).

## Préparation du 2026-12-02 — plan autorisé

- `git-filter-repo` 2.47.0 est installé dans l'espace de session, sans modification des dépendances du projet ; son option `--sensitive-data-removal` est disponible.
- [`.ignore`](.ignore) exclut le bundle généré des recherches ripgrep par défaut. Vérification avant/après : un chemin exposé avant, zéro après ; un fichier source ordinaire reste accessible. Cette exclusion ne protège pas les recherches qui ignorent volontairement les règles ou ciblent explicitement le fichier.
- Un dépôt synthétique a permis de vérifier la suppression d'un marqueur fictif du contenu et des chemins sur deux branches et un tag, sans toucher à l'historique du projet.
- Nouvelle mesure limitée au même motif et aux mêmes types de sources : 279 commits sur 356 accessibles, neuf chemins distincts dont deux portent aussi le motif dans leur nom. Le nombre de commits accessibles a changé depuis le premier contrôle ; un instantané des références et la coordination des écritures sont indispensables avant la réécriture.
- Sans lire le bundle généré, une recherche ciblée de son nom retrouve trois fichiers sources qui y font référence : deux de production et un test. Ces seules références textuelles ne prouvent pas le comportement à l'exécution ; supprimer le bundle de l'historique sans traitement adapté risquerait de casser des versions antérieures.
- Aucun historique n'a été réécrit ni publié. L'inventaire des valeurs à neutraliser et le traitement du bundle non audité restent nécessaires avant toute réécriture ; aucun nettoyage GitHub n'a été demandé.

## Décision et audit du 2026-12-02 — version actuelle

- La purge de l'historique est abandonnée par décision du responsable du projet. Les références déjà présentes dans l'historique public restent accessibles ; elles ne sont pas déclarées supprimées. Aucun remplacement de références distantes ni nettoyage GitHub n'a été effectué.
- Les trois règles d'exclusion contenant des références au pilote ont été remplacées par des motifs génériques. La protection des dossiers locaux numérotés ne dépend plus de la normalisation Unicode ; elle a été vérifiée avec Git et ripgrep, sur des noms synthétiques composés et décomposés, ainsi que sur les dossiers locaux concernés.
- Le contrôle ciblé de 319 fichiers textuels actuels et de leurs chemins ne retrouve pas le marqueur recherché. Il exclut les données locales ignorées, les fichiers générés, les fixtures, les dépendances, les sorties et les lockfiles ; il ne prouve pas l'absence de toute autre donnée sensible. Le bundle généré reste hors audit.
- Une recherche préalable a parcouru par erreur des fichiers locaux exclus et affiché leurs chemins, à cause de la différence de normalisation Unicode. Aucun de ces fichiers n'a été modifié. La règle générique et ses tests corrigent cette exclusion pour les recherches respectant les règles d'ignore ; les recherches qui les contournent ne sont pas couvertes.
- Vérifications locales renouvelées : 383 tests réussis, 41 ignorés ; `npm run check`, `npm run lint -- --quiet`, tests ciblés des règles d'exclusion et `git diff --check` réussis. Les 41 tests PowerShell et la validation live restent à effectuer.

## Validation du 2026-12-02 — PowerShell et référence live

- PowerShell 7.7.0 officiel a été utilisé depuis l'espace de session après vérification SHA-256, sans installation système. Le test ciblé du runner Bash/PowerShell réussit : 86 tests.
- Suite locale complète : 424 tests réussis, aucun ignoré ; `npm run check` et `npm run lint -- --quiet` réussis. Ces résultats concernent macOS ; aucune exécution Windows actuelle n'a été effectuée.
- La référence du flow et du workspace configurés reste à établir depuis leurs artefacts vérifiés dans un environnement autorisé ; le README précise les champs à relever et les précautions de confidentialité. Aucune connexion live ni opération d'écriture n'a été effectuée.
- Aucun workflow CI n'a été trouvé pour la branche courante au moment du contrôle ; le dernier workflow du dépôt consulté était vert sur une autre branche.

## Revue du 2026-12-02 — sorties de la régression live

- Les erreurs d'import de la suite live exposaient des identifiants et des détails internes ; les erreurs inattendues et noms de types opaques pouvaient aussi afficher des données non fiables. Les messages indiquent maintenant l'échec et le nombre concerné sans ces détails. Les identifiants de solution manquants ou invalides restent signalés explicitement.
- Vérification hors ligne : les tests ciblés reproduisent les divulgations avant correction et réussissent après correction. Suite complète sur macOS avec PowerShell : 429 tests réussis, aucun ignoré ; typecheck et lint réussis. Aucune connexion live ni opération d'écriture n'a été exécutée.
- Le workflow live utilise une condition différente de l'input déclaré pour la boucle code-first et ne fournit pas sa confirmation d'écriture. La régression code-first peut aussi afficher des noms ou détails issus du flow. Ne pas activer cette boucle sans arbitrage explicite et correction dédiée.

## Corrections et vérification du 2026-12-03 — runners et CI

- Les runners Bash et PowerShell et la comparaison de référence lisent les artefacts dans le répertoire résolu depuis `OUTPUT_DIR`, indépendamment du répertoire des rapports. Les tests couvrent les chemins absolus, relatifs et la valeur vide, ainsi que l'absence des artefacts attendus.
- Le contrôle d'identité CI masque ses sorties standard et d'erreur tout en signalant l'échec. Le workflow refuse explicitement toute demande code-first avant accès live : une vérification qui échoue après un push ne garantit pas actuellement la restauration et la sortie peut exposer des détails du flow. La correction et la validation de cette boucle restent nécessaires avant activation.
- Vérification hors ligne sur macOS avec PowerShell 7.7.0 : 443 tests réussis, aucun ignoré ; `npm run check` et `npm run lint -- --quiet` réussis. Aucune opération live, publication, push ou PR n'a été effectuée dans cette vérification ; aucune exécution Windows actuelle.
- Les trois derniers workflows Gates consultés sont verts ; ce résultat distant ne valide pas les modifications locales non publiées.

## Préparation de PR — vérification locale du 2026-12-03

- Les UUID et adresses utilisés par les exemples et tests modifiés ont été remplacés par des valeurs synthétiques. Le README conserve uniquement la taille de la suite de référence, autorisée, et omet les autres métriques live historiques.
- Vérification après cette neutralisation : `npm test` passe avec 396 tests ; 47 tests sont ignorés car PowerShell n'est plus présent après nettoyage de son runtime temporaire. `npm run check`, `npm run lint -- --quiet` et `IR_FILE=./examples/compiler-hello.json npm run compile:build` réussissent.
- Une exécution complète antérieure avec PowerShell a réussi 443 tests avant cette dernière neutralisation ; une validation Windows n'a pas été effectuée. Aucun accès live n'a été réalisé.

## Vérification live T3 — 2026-12-03

- Dans l'environnement de test autorisé, `table.list` a retourné des tables personnalisées et standard. `table.inspect` a réussi sur un exemple de chaque catégorie et a retourné les collections de métadonnées attendues (attributs, clés, relations et optionsets).
- La vérification était strictement en lecture seule. Aucun nom, GUID, décompte ni autre détail identifiant de l'environnement n'est conservé dans le dépôt.
- Il s'agit d'une preuve de fonctionnement live et de forme de réponse; aucun inventaire de référence distinct n'ayant été fourni, une comparaison exhaustive de chaque table à un inventaire attendu n'est pas affirmée.
- Le serveur MCP courant n'avait pas `DATAVERSE_URL` dans son propre processus. La vérification a donc été lancée localement par `runCommand`, avec seulement `DATAVERSE_URL` et `SOLUTION_ID` lus depuis `.env` sans les afficher.

## Vérification T4 — 2026-12-03

- Les commandes READ T4 ont été exercées dans l'environnement de test autorisé : apps model-driven/canvas, inspection d'app, webresources, vues, optionsets, rôles, bots et arbre Power Pages. Le contenu d'une webresource a été confirmé présent sans conserver son contenu ni ses métadonnées identifiantes.
- Dataverse confirme le champ `appmodulexmlmanaged`, mais sa valeur était nulle pour l'app inspectée; l'appel et le traitement de cette valeur sont validés, pas le contenu d'un sitemap XML.
- Le smoke test initial a révélé deux champs de requête invalides (`objectidtype` et `_botid_value`); ils ont été retirés/remplacés par les champs acceptés. Toutes les vérifications sont restées en lecture seule; aucune donnée d'environnement n'est conservée.
- Vérifications locales finales : `npm test` (408 réussis, 47 ignorés), `npm run check`, `npm run lint -- --quiet`, `git diff --check`; référence des commandes régénérée (49 commandes).

## Configuration du MCP — 2026-12-03

- `DATAVERSE_URL` était présent dans le `.env` local, mais le chargeur ne copiait que `SOLUTION_ID` et `TEST_FLOW_ID` dans l'environnement du processus. Le chargeur autorise maintenant les trois variables; les valeurs fournies directement au processus restent prioritaires, et les confirmations d'écriture restent exclues.
- La configuration Copilot lance directement `src/cli/mcp-cli.ts` sans variable `env` ni répertoire `cwd`; le chargeur résout donc `.env` relativement au fichier source plutôt qu'au dossier courant.
- Validation : tests du chargeur, typecheck et lint réussis. Un serveur MCP stdio local lancé depuis l'extérieur du dépôt, sans `DATAVERSE_URL` dans son environnement initial, l'a chargée depuis le `.env` du projet; les neuf commandes T4 ont fonctionné en lecture seule. La valeur n'a pas été affichée ni enregistrée.
- L'instance MCP connectée a été rechargée et testée : identité, solutions et flows répondent; huit commandes T4 ont été vérifiées en READ. `webresource.inspect` n'a pas été relancée car sa réponse contient le code source encodé; sa vérification antérieure sur le serveur MCP local reste documentée ci-dessus. L'inspection model-driven a de nouveau retourné un sitemap nul.
- La sélection de plusieurs environnements reste une évolution future nécessitant un contexte Dataverse par appel.
