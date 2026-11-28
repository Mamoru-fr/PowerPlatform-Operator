# PROJET — PowerPlatform Operator

> Source de vérité du chantier : vision, décisions, plan détaillé, audit daté.
> Méthode : tour-de-main (carte : `.vibe/plans/code-map.md`, plan obligatoire avant code, TDD sur le cœur, gates avant commit).

---

## 1. Vision

Un **control plane unique** pour la Power Platform. Priorité absolue : **gérer tout Power Automate** (le plus gros point de friction actuel), puis greffer l'interface (low-code briques + mode code + IA sur le même IR), puis DevOps. Un seul noyau, des modules par-dessus. Utilisable par un dev comme par un non-dev. L'IR est le pivot : tout (clic, YAML, IA) aboutit au même document compilé par le même noyau avec les mêmes gardes-fous.

Douleurs à tuer, par ordre :
1. **Écrire un flow à la main = 3 h de clics** → authoring code-first + IA, compiler, pousser, tester.
2. **Power Automate perd le travail** (bugs d'écriture, reload, tout à la poubelle) → tout est local d'abord, autosave, validation locale.
3. **Messages d'erreur infâmes** → erreurs structurées Operator : code, message lisible, action concernée, correction proposée.

## 2. Décisions actées (2026-11-28)

| # | Décision | Justification |
|---|---|---|
| D1 | **Monolithe modulaire à noyau unique**, pas de microservices réseau | Un seul déployable, pas d'orchestration, gates communes, extraction possible plus tard sans réécriture |
| D2 | **Auth d'abord** (avant l'UI) : un service d'identité unique, tous les modules passent par lui | L'UI devient le socle d'identification Azure ; jamais d'auth ad hoc dans un module (les modalités exactes = D7) |
| D3 | **Authoring en YAML** (schéma JSON), pas de DSL TS | Lisible non-dev, générable par IA, diffable git ; le TS reste possible derrière (l'IR est JSON) |
| D4 | **Power Automate complet avant toute UI** | La valeur est dans la boucle code-first ; l'UI sans elle n'est qu'un portail de plus |
| D5 | La matrice compilateur + suites de régression restent le **gate obligatoire** de toute évolution du noyau | Preuve locale avant preuve live, jamais l'inverse |
| D6 | Erreurs : catalogue central avec codes + message lisible + suggestion | Différenciateur produit dès le jour 1 |
| D7 | **Toute commande exige une authentification à chaque exécution.** Pas de cache de token sur disque côté CLI. Le CLI direct authentifie contre Azure à chaque exécution ; l'UI est le seul broker de session (elle stocke le token et l'injecte aux commandes qu'elle exécute). Exception CI : pipelines = service principal (non-interactif, secret/managed identity) — authentifié à chaque exécution aussi | Posture de sécurité explicite : aucune credential persistante hors session UI ; chaque exécution est traçable à une authentification |

## 3. Architecture Jupiter (structure de référence)

```text
                    ┌─────────────────────────────────┐
                    │        JUPITER — OperatorCore     │
                    │  identité · contexte · IR ·       │
                    │  compilateur · sécurité ·         │
                    │  résolution · registre (contrat)  │
                    │  workspace/index (tableau de bord)│
                    └─────────────────────────────────┘
                       ↑ chacun dépend du noyau, jamais des autres
       ┌───────────┬──┴────────┬───────────┬───────────┐
       │           │           │           │           │
   Power       Dataverse    Power       Power      Power Platform
   Automate    (client,    Apps        Pages      Admin (envs,
   (priorité    tables,     (canvas,    (portails)  DLP, capacité)
    absolue)    données)    model-driven)
       │           │
       │           └── le FetchXML Builder se branche ICI (service externe)
       │
       └── Azure DevOps = service proche du noyau (ALM : builds, pipelines,
           promotions d'environnement) — jamais de dépendance croisée avec
           les autres lunes
```

**Règles d'orbite (non négociables)** :
1. Une lune ne parle qu'à Jupiter (noyau) et à l'API Microsoft de son domaine — jamais à une autre lune.
2. Jupiter ne connaît pas les lunes : il expose identité, contexte, sécurité et registre ; les lunes s'enregistrent.
3. Un service externe (DevOps, FetchXML Builder, GitHub…) se connecte via le registre du noyau ou via une lune — jamais en court-circuitant le noyau (pas d'appel HTTP direct aux API Microsoft hors adapter).
4. L'interface (le tableau de bord du train) consomme le registre de commandes du noyau — elle ne sait même pas quelles lunes existent.

**Lunes futures dans l'ordre d'orbite** : Power Automate (1) → Dataverse (2) → Power Apps (3) → Power Pages (4) → Power Platform Admin (5) → Power BI (6, si l'API le rend pertinent). **Services externes** : Azure DevOps (proche), FetchXML Builder (séparé, branche la lune Dataverse), SharePoint/Teams directs si besoin.

Le bâtiment : un socle « fade mais extrêmement robuste » (Jupiter + lunes = gros blocs de 2,5 tonnes), et par-dessus on empile des briques de 2 grammes — petits services, prompts packs, icônes, raccourcis, automatisations — chacun apportant beaucoup de confort pour peu de masse. Une brique de 2 grammes ne doit JAMAIS faire vaciller un bloc de 2,5 tonnes : c'est le rôle des gates.

## 4. Plan détaillé

### Phase 0 — Socle identité + qualité (court, bloquant pour le reste)

| Tâche | Fichiers | Gate d'acceptation |
|---|---|---|
| **0.1 Service d'identité à deux modes** (décision D7) : (a) mode **direct** — chaque commande CLI authentifie contre Azure à cette exécution (InteractiveBrowserCredential ou device code), **aucun token persisté sur disque** ; (b) mode **délégué** — un credential peut être **injecté par l'appelant** (la future UI, via son propre token de session) ; les commandes ne savent jamais lequel est actif | `src/auth/*` (refonte `credential.ts`, `token-provider.ts`), `src/cli/index.ts` | (a) chaque exécution CLI live déclenche une authentification ; (b) injection d'un credential de test passe par un unique point d'entrée ; grep : aucun module n'instancie un credential lui-même ; `AUTH_DEBUG` documenté |
| **0.2 Audit des accès live** : aucun module n'appelle Dataverse sans passer par le service d'identité | grep `getCredential` / `InteractiveBrowser` | 1 seul point d'entrée d'auth dans `src/` |
| **0.3 Catalogue d'erreurs** : codes existants (validate, containers, matrix) → messages structurés (code, humanMessage, suggestion, nodeId) | `src/core/errors.ts`, `src/compiler/model.ts` | Chaque code de la matrice a un message lisible ; régression `regression:error-catalog` |
| **0.4 PROJET.md + carte tenus à jour à chaque session** (méthode) | ce fichier, `.vibe/plans/code-map.md` | Audit daté à chaque fin de session |

### Phase 1 — 100 % Power Automate en local (le cœur de la valeur)

Objectif : **tout ce qu'Odyssée utilise se compile, se valide et se round-trip localement**.

| Tâche | Fichiers | Gate d'acceptation |
|---|---|---|
| **1.1 Brique `core.response`** (122 actions réelles !) : schema/body/statusCode | `bricks/sdk.ts`, `bricks/config.ts`, `compiler/validate.ts`, `compiler/bricks.ts`, `matrix/registry.ts` + 2 fixtures | Matrice +1 cas PASS (validate/build/shape/roundtrip/negative) |
| **1.2 Brique `powerautomate.childFlow` compilable** (58 actions) | idem + `flows/patcher` non concerné | Matrice +1 cas PASS |
| **1.3 Trigger `core.recurrenceTrigger`** (3 flows) | idem + `compiler/bricks.ts` (compileTrigger) | Matrice +1 cas PASS |
| **1.4 Trigger `dataverse.businessEventTrigger`** (BusinessEventsTrigger) | idem + `connectors/recognizers/dataverse.ts` | Matrice +1 cas PASS |
| **1.5 Régression "Odyssée réel"** : importer les 46 flows de la solution → stats de couverture (opaque → minimum), les flows 100 % supportés passent validate+build+roundtrip | `src/compiler/odyssee-regression.ts` + script npm + `scripts/odyssee-regression.sh` | 0 crash ; % de nœuds opaques mesuré et affiché ; baseline documentée |
| **1.6 Reconnaissance des ops non natives restantes** (`aibuilderpredict`, `Expression` legacy, ops SharePoint hors matrice) : import propre en `recognized`, pas opaque | `bricks/microsoft/*`, recognizers | Le nombre d'opaque par flow Odyssée baisse ; ir.nodes opaque < baseline |

### Phase 2 — Architecture : le noyau et ses modules (mécanique, sécurisée par les suites)

Découpage **interne au même repo/déployable** (D1) :

```text
src/
├── core/          OperatorCore : IR, compiler, safety, resolution, errors
├── adapters/      Microsoft adapters : dataverse, power-automate, sharepoint, identity
├── services/      FlowService, SolutionService, SnapshotService, WorkspaceService…
└── apps/cli       CLI mince (dispatch → services)
```

| Tâche | Gate |
|---|---|
| **2.1 Déplacer sans réécrire** : `ir/`, `compiler/`, `bricks/`, `security/`, `safety/`, `resolution/`, `expressions/`, `core/` → `core/` ; `dataverse/`, `flows/`, `connectors/` (accès réseau) → `adapters/` ; regrouper la logique métier en `services/` | `tsc` + toutes les suites vertes **à chaque mouvement** (un dossier par commit) |
| **2.2 Frontières strictes** : un service n'importe jamais un adapter directement ; seuls les adapters parlent HTTP ; règles d'import vérifiées (lint/gate script) | Gate `maintainability` étendu à ces règles |
| **2.3 Registre de commandes = contrat de services** (déjà 34 catalogées READ/WRITE) : chaque service expose ses commandes, le CLI et la future UI consomment le même registre | `command:list` reflète la nouvelle structure |

### Phase 3 — Boucle code-first complète (authoring, push, packaging)

| Tâche | Détail | Gate |
|---|---|---|
| **3.1 Format d'authoring YAML** + schéma JSON : nœuds briques, edges, exprès simple ; `flow new` (template), `flow pull` (live → YAML), `flow render` (YAML → IR) | `src/authoring/` (parse + emit YAML), 1 fixture YAML par famille | Round-trip YAML → IR → YAML idempotent (régression dédiée) |
| **3.2 `flow push`** : YAML → IR → validate → compile → plan → snapshot → **CONFIRM_WRITE** → apply → read-back → diff vérifié ; et `flow verify` (tout sauf l'écriture) | `src/services/flow-push.ts`, s'appuie sur `integration/add` prouvé | Pousser un flow nouveau sur l'env de test, le relire, le restaurer — zéro perte |
| **3.3 Packaging** : regrouper des flows + composants en paquet versionné (lien solutions), manifeste de déploiement (env vars + refs par environnement, comme `deploymentSettings.json` d'Odyssée) | `src/services/package.ts` | Créer/importer un paquet avec 2 flows, dry-run de déploiement |
| **3.4 IA-ready** : publier le schéma IR + schéma YAML + prompt pack ; toute sortie d'IA est un IR soumis aux mêmes gates (validate → matrix) | `docs/` + `flow verify` | Un IR généré par IA est accepté ou rejeté avec un message lisible (jamais écrit en silence) |

### Phase 4 — Interface web (le socle visuel)

| Tâche | Détail | Gate |
|---|---|---|
| **4.1 Socle Next.js** consommant les services (pas d'appel API direct) ; **auth via le service d'identité** (login Azure dans le navigateur, session injectée au noyau — décision D2) | `apps/web/` | Login une fois → toutes les commandes de lecture vivent |
| **4.2 Éditeur de flow** : React Flow (nœuds = briques, **icônes des connecteurs** récupérées du catalogue Microsoft), panneaux de propriétés générés des schémas de briques, **autosave local** (plus jamais de perte), validation locale en continu avec les erreurs Operator lisibles | `apps/web/flows/` | Éditer un flow du bac à essai sans jamais perdre une modification ; chaque erreur affichée a un code + suggestion |
| **4.3 Mode code** : Monaco éditant le YAML, et le graphe se resynchronise (même IR) ; mode IA (générer un morceau de flow → passe par validate) | `apps/web/flows/code/` | Bascule visuel ↔ code sans perte |
| **4.4 Palette low-code** : briques du SDK avec niveaux de risque, writes derrière confirmation | — | Un non-dev construit un flow simple sans écrire de code |
| **4.5 Global Search** ensuite (Ctrl+K : flows, tables, variables, solutions) | — | Recherche < 200 ms sur le workspace indexé |

### Phase 5 — DevOps & pipelines (la Power Platform et DevOps dans une seule solution)

| Tâche | Détail |
|---|---|
| **5.1 Connecteur Azure DevOps** (REST) : projets, repos, pipelines, runs — en module service avec le même modèle READ/WRITE |
| **5.2 Vue pipeline ↔ solution** : exécuter un build, suivre le run, voir les artefacts de déploiement liés à une solution (modèle déjà présent dans l'export Odyssée : `build-224590.yml`, `deploy-224590.yml`) |
| **5.3 Promotion contrôlée** : diff solution UAT ↔ PRD (config par environnement), déploiement via pipeline + read-back + rollback |

### Horizon — MCP / agents (après la phase 4)

Exposer le noyau Operator en serveur MCP : tout agent IA (Copilot, Claude, agents custom) opère la Power Platform **à travers** les gates Operator (validate, snapshot, read-back, restore). Operator devient la couche d'autorisation/audit entre l'IA et la plateforme.

## 5. Séquencement (horizon long)

```text
Phase 0 (auth, erreurs)   — 1 à 2 sessions
Phase 1 (Power Automate 100 %) — 3 à 4 sessions   ← ON EST LÀ-DESSUS EN PREMIER
Phase 2 (modules/noyau)  — 2 sessions (mécanique, suites vertes à chaque pas)
Phase 3 (authoring+push) — 3 sessions   ← premier jalon "utilisable au quotidien"
Phase 4 (UI)              — le gros chantier visuel, après 3
Phase 5 (DevOps)          — après ou en parallèle de 4
```

**Critère de réussite du produit (rappel)** : écrire un flow en minutes (fichier ou IA), le pousser, le tester — et ne jamais perdre une modification, ne jamais voir un message d'erreur illisible.

## 6. Zoom — toutes prochaines actions (dans l'ordre)

### A1 — Service d'identité à deux modes (Phase 0.1, décision D7) — *première action de la prochaine session*

Étapes (TDD sur le cœur) :
1. Test d'abord : `src/auth/identity.test.ts` — (a) chaque exécution → auth Azure, zéro persistance disque ; (b) credential injecté → utilisé tel quel, pas de popup.
2. `src/auth/identity.ts` : point d'entrée unique `resolveCredential(options)` — si `options.credential` injecté (futur UI/CI), l'utiliser ; sinon `InteractiveBrowserCredential` pour CETTE exécution.
3. `src/auth/credential.ts` : plus de singleton de credential partagé entre invocations.
4. Commande `operator whoami` (affiche le compte authentifié de l'exécution en cours — utile aussi à l'UI).
5. Audit : grep — aucun module n'instancie un credential lui-même ; aucun token écrit sur disque hors session UI.

**Gate** : chaque exécution CLI live déclenche bien une authentification ; l'injection de credential passe par le point d'entrée unique ; suites toujours vertes. (Pas de « 0 popup » : c'est le comportement voulu — l'UI le fera disparaitre plus tard, pas le CLI.)

### A2 — Catalogue d'erreurs lisibles (Phase 0.3)

1. Recenser les codes existants (`grep -rn "code: \"" src/compiler`) : validate, containers, matrix, security.
2. `src/core/errors.ts` : registre code → { humanMessage, suggestion, docAnchor }.
3. `compile:validate` + probes affichent le message lisible + la suggestion.
4. Régression `regression:error-catalog` : chaque code de la matrice a une entrée.

### A3 — Brique `core.response` (Phase 1.1) — *la plus grosse valeur immédiate*

Suivre la recette du code-map §5, dans l'ordre :
1. Test négatif + positif d'abord (fixtures `examples/compiler-response.json` / `-invalid.json`).
2. `src/bricks/sdk.ts` (manifeste), `src/bricks/config.ts` (import : `inputs.statusCode/body/schema`), `src/compiler/validate.ts` (+ `RESPONSE_*` codes si besoin), `src/compiler/bricks.ts` (compile).
3. Cas matrice + négatif dans `src/compiler/matrix/registry.ts`.
4. **Gate** : matrice 19/19, round-trip OK, Odyssée : les 122 actions `Response` passent en `native`.

### A4 — Brique `powerautomate.childFlow` compilable (Phase 1.2) — même recette, gate : matrice 20/20.

### A5 — Régression « Odyssée réel » (Phase 1.5) : importer les 46 flows → stats de couverture, validate+build+roundtrip sur les flows 100 % supportés. **Gate** : 0 crash, % opaque mesuré et stocké comme baseline.

### A6 — Triggers `Recurrence` puis `BusinessEvent` (Phases 1.3–1.4) — gate : matrice 22/22 = **couverture 100 % d'Odyssée**.

Chaque action = 1 session de travail, gates vérifiées, audit §7 mis à jour à la fin.

## 7. Audit de session (à dater à chaque fin de session)

### 2026-11-28
- Scripts `scripts/*.sh` macOS créés (19), équivalents des .ps1.
- `examples/` recréé (47 fixtures) : **matrice 18/18 PASS**, toutes suites locales vertes.
- Solution Odyssée analysée : baselines reproductibles, flow de test catégorisé, cartographie `docs/cartographie-odyssee.md`.
- Carte du repo : `.vibe/plans/code-map.md`.
- README réécrit en français (professionnel, 10 sections).
- Décision D7 actée : authentification à chaque exécution, UI = seul broker de session.

### 2026-11-28 — A1 : service d'identité à deux modes (branche `feature/a1-service-identite`)
- `src/auth/identity.ts` : `resolveCredential()` = point d'entrée unique (mode direct : InteractiveBrowserCredential **par exécution** ; mode délégué : credential injecté utilisé tel quel). `decodeAccessTokenClaims` + `describeAccount` pour `whoami`. **Zéro persistance disque.**
- Refonte : `credential.ts` (plus de singleton), `service.ts` (injection acceptée), `application/context.ts` (option `credential`, reset test).
- Commande `operator whoami` (`npm run whoami`) : affiche le compte authentifié de l'exécution en cours.
- Régression `regression:identity` (TS) + wrappers `.sh`/`.ps1` + ajout aux suites `regression-all` (les 2 plateformes).
- **Gates** : tsc ✅ · identity-regression ✅ · artifact-security ✅ · hold-safety ✅ · maintainability ✅ · whoami live ×2 ✅ (token différent à chaque exécution = D7 prouvé) · audit grep ✅ (seul `identity.ts` instancie un credential).
- Reste : PR vers `develop`, puis A2 (catalogue d'erreurs) / A3 (brique Response).
