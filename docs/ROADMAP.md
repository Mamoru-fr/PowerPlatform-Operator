# ROADMAP — PowerPlatform Operator

> **La programmation actuelle du chantier, versionnée sur GitHub** pour survivre aux changements de machine/support.
> Le détail vivant (décisions, contexte sensible, journal complet) reste dans le `JOURNAL.md` **local et gitignoré** (par défaut de confidentialité) et dans `.vibe/plans/` (local).
> Ce fichier dit l'état réel : il est mis à jour à chaque palier. Source de vérité complémentaire : le `README.md` (état du code, gates, décisions D1-D9).

---

## État au 2026-12-01 (nuit)

| Élément | État |
|---|---|
| Registre de commandes | **49/49 commandes réellement appelables** — le vocabulaire `catalogOnly` est supprimé du code (`catalog.ts` n'existe plus) |
| MCP `power-operator` | `operator_list` / `operator_help` / `operator_run` — serveur stdio branché, elicitation pour les WRITE, auth déléguée (D7), budget de sortie |
| Tests | 218/218 offline (TDD, négatifs obligatoires) + suites de régression (matrice 23/23, sweep 60, error-catalog 90 codes) |
| Preuves live | Chaque contrôleur prouvé sur le tenant réel (flow de test dédié, hash final = hash initial à chaque écriture) |
| Version | Tag **v2.8.0** en préparation (palier : exposition complète READ + WRITE du MCP) — le bump `package.json` accompagnera la première PR de la phase 3.5 |

## Les phases

### ✅ Phase 1-2 — Power Automate 100 % + socle (v2.4 → v2.5.0)
Matrice 23/23 = 100 % des patterns d'une solution PowerPlatform, boucle code-first pull/push/verify, socle (identité D7, catalogue D6, CI, lint).

### ✅ Phase 3 — Code-first (C1/C3, partiel C2)
Authoring YAML de l'IR (D3), IA derrière les gates (MCP + plan/apply/rollback), flow.create. C2 packaging : source pack fait, **diff/restore au niveau solution restant** (#50).

### ✅ Phase M — Le MCP (v2.7.0 → v2.7.3)
Serveur stdio, registre auto-descriptif, elicitation, auth déléguée, budget de sortie, plugin Vibe.

### ✅ Catalog completion (v2.7.3 → v2.8.0)
- Tranche READ : 25 contrôleurs (PR #123) — flow, solution, env-var, connection-reference, workspace, impact, ir.import, connector, compile, snapshot
- Tranche WRITE : 5 contrôleurs (PR #126) — flow.apply/rollback, snapshot.restore, compile.probe, integration.add
- Fix componenttype 372 (PR #125) : filtrage par solution direct, plus de faux zéros

### ▶ Phase 3.5 — Gérer une solution dans son ensemble (active)
**Design complet et validé (arbitrages Alexis du 2026-12-01) : [`docs/roadmap/phase-3-5-solutions-design.md`](./roadmap/phase-3-5-solutions-design.md)** — inventaire live d'une solution PowerPlatform (XXX composants, XX types), cartographie API Dataverse par type, veille (pac CLI, MCP officiel, XrmToolBox), surface proposée.

**Avancement au 2026-12-03** — **T1 validé**. **T3 implémenté et vérifié live** en lecture seule. **T4 implémenté** : les commandes READ couvrent apps, webresources, vues, optionsets, rôles, bots et l'arbre Power Pages; tests, typecheck et lint locaux passent, et le smoke test live a réussi après correction de deux champs de requête. Le contenu XML du sitemap n'a pas été démontré : le champ `appmodulexmlmanaged` était nul pour l'app inspectée. **T5 à T7 en cours dans un worktree local non livré** : commandes de gestion, lignes, export/import et PAC partiellement vérifiées en live sur des fixtures synthétiques. Publication isolée d'une solution et suppression restaurable 30 jours restent bloquées ; les preuves et limites sont détaillées dans [PROJET.md](../PROJET.md).

**Vérification live T3 au 2026-12-03** — `table.list` a retourné des tables personnalisées et standard dans l'environnement de test autorisé. `table.inspect` a renvoyé les métadonnées attendues pour un exemple de chaque catégorie. Test READ uniquement; noms, GUID et métriques d'environnement non consignés. Cette preuve confirme les appels et leur forme de réponse, mais ne prétend pas comparer l'inventaire complet à une référence indépendante.

**Vérification live T4 au 2026-12-03** — Les listes et inspections d'apps, webresources, vues, optionsets, rôles et bots ainsi que `powerpages.tree` ont réussi en READ. Le sitemap XML n'a pas été confirmé car la valeur renvoyée était nulle pour l'app model-driven inspectée. Les sorties et identifiants de l'environnement ne sont pas conservés.

Paliers :
1. **Palier 1 — 18 commandes READ** : map des types (plus aucun `unknown`), `solution.component.list`, `table.list/inspect`, `app.list/inspect`, `webresource.list/inspect`, `view.list`, `optionset.list`, `role.list`, `bot.list`, **arborescence Power Pages** (site → pages — décision Alexis)
2. **Palier 2 — ~13 WRITE/CRITICAL** : solution.create/component.add/remove/publish, table.row.list/get/create/update (CRITICAL double confirmation — deleteRow reste bloqué par design), environment-variable.value.set, webresource.upload
3. **Palier 3** : export/import et pack/unpack CRITICAL, suivi d'import READ, version WRITE ; `pac` est utilisé pour pack/unpack.

Découpage : T1 (map des types) → T3 (tables) → T4 (apps/webresources/vues/optionsets/rôles/bot + portail) → T5 (gestion unmanaged) → T6 (lignes CRITICAL) → T7 (export/import, après arbitrage).

### À venir
- **Phase 4 (#23)** — l'interface : U1 socle Next.js + broker d'auth UI, U2 éditeur visuel low-code (React Flow + Monaco, vues briques ↔ code), U3 dashboard erreurs D6 + Global Search — branchée sur la même couche `commands/`
- **Phase 5 (#41)** — DevOps : connecteur Azure DevOps (D1), promotion UAT/PRD contrôlée (D2)
- **#94** — arbitrages de direction (desktop-first) : décision Alexis

## Les décisions ouvertes (à trancher par Alexis)

1. `flow.rollback` / `snapshot.restore` : bascule en CRITICAL (double confirmation) ? (PR #126, écart 1)
2. `integration.add` : transposer la garde « flow jetable » CLI au contrôleur ? (PR #126, écart 2)
3. Résolution AUTO de connexion : refus propre non-interactif quand l'ambiguïté exige stdin (bloquant pour une IA sans `connectionReferenceLogicalName`)
4. Phase 3.5 paliers 2-3 : solutions managed (lecture seule ?), publication ciblée vs PublishAllXml, export zip vs source YAML, CRUD lignes sans delete (validé en principe — le MCP officiel le fait), tables standard (décidé : affichées avec marqueur)
5. Version : le bump `package.json` → 2.8.0 accompagne la première PR de la phase 3.5

## Règles de chantier (rappel — le détail est dans AGENTS.md)

TDD rouge avant vert · gates pre-commit (tsc + oxlint + tests, verdicts lus en code de sortie) · preuves live obligatoires quand le comportement live est touché · négatifs obligatoires · merge par Alexis seul · JOURNAL local à jour à chaque session · le README ne ment jamais.
