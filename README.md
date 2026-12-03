# PowerPlatform Operator

> **Le control plane unifié de la Power Platform.** Un noyau robuste, des services qui s'y branchent, une seule interface — pour les développeurs comme pour les non-développeurs.

![Version](https://img.shields.io/badge/version-2.7.3-blue?style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-strict%20%2F%20ES2022-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Node](https://img.shields.io/badge/Node.js-%E2%89%A5%2020-339933?style=flat-square&logo=node.js&logoColor=white)
![Plateformes](https://img.shields.io/badge/plateformes-macOS%20%C2%B7%20Windows-lightgrey?style=flat-square)
![Statut](https://img.shields.io/badge/statut-noyau%20valid%C3%A9-success?style=flat-square)
![Droits](https://img.shields.io/badge/%C2%A9-Alexis%20Santos%20--%20tous%20droits%20r%C3%A9serv%C3%A9s-8B0000?style=flat-square)

**Power Automate au code-first, en sécurité.** Operator transforme la plateforme la plus cliquée du monde Microsoft en quelque chose qui se lit, s'écrit, se compile, se pousse et se vérifie — comme du vrai logiciel.

| | |
|---|---|
| **Ce que c'est** | Un noyau TypeScript (IR + compilateur + sécurité) qui opère Power Automate et Dataverse par la ligne de commande |
| **Ce qu'il remplace** | Les allers-retours entre Maker Portal, Admin Center, XrmToolBox et les scripts jetables |
| **Ce qu'il n'est pas** | Un clone du designer Microsoft — Operator a son propre modèle, plus strict et plus sûr |
| **Statut** | Socle dur validé : le produit graphique se construit par-dessus |

---

## Sommaire

1. [Les trois douleurs que Operator tue](#1-les-trois-douleurs-que-operator-tue)
2. [Operator en une minute (exemples)](#2-operator-en-une-minute-exemples)
3. [Architecture Jupiter](#3-architecture-jupiter)
4. [L'IR — le pivot de tout](#4-lir--le-pivot-de-tout)
5. [Le compilateur](#5-le-compilateur)
6. [La philosophie sécurité](#6-la-philosophie-sécurité)
7. [Démarrage rapide](#7-démarrage-rapide)
8. [Les commandes](#8-les-commandes)
9. [Qualité — les gates et les preuves](#9-qualité--les-gates-et-les-preuves)
10. [Décisions d'architecture](#10-décisions-darchitecture)
11. [Feuille de route](#11-feuille-de-route)
12. [Versions et audit](#12-versions-et-audit)
13. [FAQ](#13-faq)
14. [Documentation](#14-documentation)
15. [Brancher le MCP — utiliser Operator depuis une IA](#15-brancher-le-mcp--utiliser-operator-depuis-une-ia)

---

## 1. Les trois douleurs que Operator tue

| Douleur | Réponse Operator |
|---|---|
| 😱 **Écrire un flow à la main = des heures de clics.** Un lien brisé à la 57e action, et on recommence. | Authoring code-first (YAML) et génération assistée par IA : on écrit, Operator compile, valide, pousse et relit. |
| 🗑️ **Power Automate perd le travail.** Bugs d'écriture, rechargements, tout à la poubelle. | Tout est local d'abord : autosave, validation locale, snapshots. Rien ne se perd jamais. |
| 🤬 **Les messages d'erreur sont illisibles.** « Bad request » sans autre indice. | Chaque erreur Operator est structurée : code, message lisible, action concernée, correction proposée. |

> **Le critère de réussite du produit** : écrire un flow en minutes (fichier ou IA), le pousser, le tester — et ne jamais perdre une modification, ne jamais voir un message d'erreur illisible.

---

## 2. Operator en une minute (exemples)

*Trois sessions typiques — sorties illustratives, les commandes sont réelles.*

**Lire un flow live comme un graphe, pas comme du JSON :**

```bash
FLOW_ID=08a1f2cd-... npm run flow:inspect

#  Flow "Update Demand Status"
#  62 nœuds · 144 arêtes · 0 opaque
#  Trigger   : Dataverse — row changed (demands)
#  Actions   : Get Row, Update Row, Condition, Scope ×3, Terminate
#  Writes    : demands (1 table)  → CONFIRM_WRITE requis pour tout apply
```

**Compiler un IR et prouver le round-trip :**

```bash
IR_FILE=examples/compiler-hello.json npm run compile:roundtrip

#  validate  ✔ (3 warnings, 0 error)
#  build     ✔ definition.json → output/compiler/
#  roundtrip ✔ equivalent: true   ← l'aller-retour ne perd rien
```

**La suite de régression complète, avant chaque push :**

```bash
./scripts/regression-all.sh

#  [1/8] matrix           18/18 PASS
#  [2/8] containers       PASS
#  [3/8] snapshots        PASS
#  ...
#  ALL 2.4.1.8.2 REGRESSION SUITES PASSED
```

---

## 3. Architecture Jupiter

Un **noyau massif** (OperatorCore) autour duquel orbitent des **lunes** (modules de service). Chaque lune dépend du noyau, jamais d'une autre lune :

```mermaid
flowchart TB
    JUP["JUPITER — OperatorCore<br/>identité · contexte · IR · compilateur<br/>sécurité · résolution · registre · workspace"]
    UI["Interface (à venir)<br/>consomme le registre du noyau"]
    PA["Power Automate<br/>priorité absolue"]
    DV["Dataverse<br/>tables, données"]
    APPS["Power Apps"]
    PAGES["Power Pages"]
    ADMIN["Power Platform Admin<br/>envs, DLP, capacité"]
    AZDO["Azure DevOps<br/>(service proche du noyau)"]
    FXB["FetchXML Builder<br/>(service externe)"]
    UI -->|registre de commandes| JUP
    JUP --- PA
    JUP --- DV
    JUP --- APPS
    JUP --- PAGES
    JUP --- ADMIN
    DV -. branche ici .-> FXB
    JUP -. ALM .-> AZDO
```

**Règles d'orbite (non négociables)** :

1. Une lune ne parle qu'au noyau et à l'API Microsoft de son domaine — jamais à une autre lune.
2. Le noyau ne connaît pas les lunes : il expose identité, contexte, sécurité et registre ; les lunes s'enregistrent.
3. Un service externe se connecte via le registre ou une lune — jamais en court-circuitant le noyau.
4. L'interface consomme le registre de commandes — elle ne sait même pas quelles lunes existent.

L'implémentation actuelle est un **monolithe modulaire** (un seul déployable, frontières strictes) : un module peut être détaché en service séparé **sans réécriture**. Le bâtiment : des blocs de 2,5 tonnes (noyau et lunes), et par-dessus des briques de 2 grammes (prompts packs, raccourcis, automatisations) — une brique de 2 grammes ne doit **jamais** faire vaciller un bloc de 2,5 tonnes : c'est le rôle des gates.

---

## 4. L'IR — le pivot de tout

Chaque flow est importé dans une **représentation intermédiaire** (IR) en graphe — nœuds, arêtes de contrôle / conteneur / données — plutôt que manipulé comme du JSON brut :

```text
flow live Microsoft ──import──▶ IR (graphe) ──compile──▶ definition.json ──push──▶ flow live
        ▲                        │      ▲
        └────── read-back ◀───────┘      └── validation locale, analyse d'impact,
                                              round-trip, diff, IA : tout passe par l'IR
```

Pourquoi c'est le pivot :

- **Validation locale** : un flow est vérifié avant même de toucher Microsoft.
- **Round-trip prouvé** : IR → compilé → re-importé = equivalent `true`. L'aller-retour ne perd rien.
- **Analyse d'impact** : le graphe répond à « qui dépend de cette colonne ? ».
- **IA-ready** : toute sortie d'IA est un IR soumis aux mêmes gates — jamais écrit en silence.
- **Interface future** : l'éditeur visuel n'éditera jamais le JSON Dataverse — il édite l'IR versionnée (voir [ARCHITECTURE.md](ARCHITECTURE.md)).

---

## 5. Le compilateur

IR → definition Power Automate, brique par brique, chaque brique avec ses six gates (validate · build · shape · dependencies · roundtrip · negative) :

| Catégorie | Couvert aujourd'hui |
|---|---|
| **Contrôle** | Condition, Scope, Foreach, Switch, Until, Terminate |
| **Données** | Parse JSON, Initialize/Set/Increment Variable, Append String/Array, Select, Filter Array |
| **Dataverse** | Trigger row-changed, Get/List/Create/Update Row — **deleteRow volontairement bloqué** |
| **Connecteurs natifs** | SharePoint (7 opérations), Office 365 Users (2), Teams (1) |

Le compilateur couvre **~85 % des types d'actions réellement utilisés** dans la solution pilote. Les briques manquantes (`Response`, child flow, `Recurrence`, `BusinessEvent`) sont planifiées en priorité (feuille de route, phase 1).

---

## 6. La philosophie sécurité

La sécurité n'est pas une feature d'Operator : c'est **le produit**.

### READ vs WRITE, sans exception

Chaque commande du registre est cataloguée avec son effet. Toute écriture exige **`CONFIRM_WRITE=YES`** + un snapshot pris avant le geste. `deleteRow` est bloqué au niveau du compilateur — pas désactivé, **absent**.

### Le pattern probe (une écriture ne se fait jamais à l'aveugle)

```mermaid
sequenceDiagram
    participant O as Opérateur
    participant K as Noyau
    participant M as Microsoft (live)
    O->>K: inspect
    K->>M: read (flow)
    O->>K: plan (mutation locale)
    K-->>O: diff à valider
    O->>K: apply (CONFIRM_WRITE=YES)
    K->>M: snapshot avant
    K->>M: write
    K->>M: read-back + verify
    K->>M: restore exact (hash avant/après identiques)
```

### Authentification à chaque exécution (décision D7)

Aucune credential persistante côté CLI : chaque exécution s'authentifie contre Azure. La future interface sera l'unique broker de session (elle stocke le token et l'injecte aux commandes qu'elle exécute). Chaque exécution est traçable à une authentification.

### Artefacts classés

- **DIAGNOSTIC** : redacted avant persistance — jamais un secret brut dans un diagnostic.
- **RECOVERY** : exact, marqué sensible, pour restaurer.

---

## 7. Démarrage rapide

```bash
# 1. Installer (pnpm recommandé — lockfile fourni ; npm fonctionne aussi)
pnpm install

# 2. Vérifier que le noyau compile (TypeScript strict)
npm run check

# 3. Lancer toute la suite de régression locale
./scripts/regression-all.sh              # macOS / Linux (bash)
#   ou, Windows :  npm run regression:all (PowerShell)

# 4. Inspecter un flow réel (auth Azure à chaque exécution)
FLOW_ID=<id-du-flow> npm run flow:inspect
FLOW_ID=<id-du-flow> npm run flow:graph
```

**Prérequis** : Node.js ≥ 20 (validé sur v22) · un compte Azure avec accès à un environnement Dataverse.

**Variables d'environnement principales** :

| Variable | Rôle |
|---|---|
| `DATAVERSE_URL` | URL de l'environnement, obligatoire pour les commandes Dataverse |
| `FLOW_ID` / `SOLUTION_ID` | Cibles des commandes flow / solution |
| `TEST_FLOW_ID` | Identifiant du flow de test ; obligatoire pour construire l'index workspace et pour la régression code-first |
| `IR_FILE` | Fichier IR à compiler |
| `CONFIRM_WRITE` | `YES` = autoriser une écriture live (jamais par défaut) |

Pour le développement local, copier `.env.example` vers `.env` et renseigner l'URL Dataverse ainsi que les identifiants dans un environnement autorisé. Seuls `DATAVERSE_URL`, `SOLUTION_ID` et `TEST_FLOW_ID` sont chargés depuis ce fichier, ignoré par Git ; les variables déjà fournies par le processus restent prioritaires. Les confirmations d'écriture ne sont jamais chargées depuis `.env`. Sans `TEST_FLOW_ID` valide, l'indexation et l'analyse d'impact s'arrêtent explicitement. Les autres flows sont classés `UNKNOWN` et restent inclus dans l'analyse d'impact, y compris après changement de l'identifiant configuré.

Pour la CI live, configurer `SOLUTION_ID` et `TEST_FLOW_ID` comme secrets GitHub du dépôt ; le workflow les transmet au processus. Ne pas publier leurs valeurs dans le code ou les journaux.

La régression `regression:code-first` modifie le flow de test et tente ensuite de le restaurer ; la restauration après un échec postérieur au push n'est pas garantie. Ne pas l'exécuter tant que ce cas n'est pas sécurisé et validé. Elle exige `CONFIRM_WRITE=YES` dans l'environnement du processus, jamais chargé depuis `.env`.

Le runner de régression complet exige également `REGRESSION_BASELINE_JSON` dans l'environnement du processus, avec les mesures vérifiées pour le flow et le workspace ciblés. Il ne charge pas cette référence depuis `.env`. Son format est :

```json
{
  "flow": { "connectorCount": 0, "nodes": 0, "edges": 0, "risk": "LOW" },
  "workspace": { "nodes": 0, "detailedEdges": 0, "impactEdges": 0 }
}
```

Les valeurs ci-dessus sont fictives, pas une référence validée. Sans référence, la gate est `MISSING` et la suite échoue. Les comptes sont des entiers positifs ou nuls ; `risk` accepte `LOW`, `MEDIUM`, `HIGH` ou `CRITICAL`. Les rapports masquent les identifiants ; les sorties des sous-commandes sont masquées pour préserver leur confidentialité.

Dans un environnement autorisé, établir la référence à partir d'artefacts vérifiés pour les cibles courantes : `count` dans `output/connectors/<flowId>.json`, longueurs de `nodes` et `edges` et valeur `risk` dans `output/ir/<flowId>.json`, puis `summary.nodes`, `summary.detailedEdges` et `summary.impactEdges` dans `output/workspace-index/<solutionId>/index.json`. Ces chemins utilisent `OUTPUT_DIR` lorsqu'il est défini, sinon `./output` ; une valeur vide désigne le répertoire courant. Le répertoire des rapports du runner est distinct : `./output/regression` par défaut, personnalisable par `--output-dir` en Bash ou `-OutputDirectory` en PowerShell. Ces artefacts peuvent contenir des données sensibles ; ne pas les publier ni transmettre leurs identifiants.

La régression live indique le nombre d'échecs d'import sans afficher les identifiants des flows ni les détails internes ; les noms des types opaques sont également masqués.

---

## 8. Les commandes

`npm run` expose une cinquantaine de commandes ; la liste complète et à jour vit dans `package.json` — elle fait foi. Les familles :

| Famille | Commandes `npm run …` | Effet |
|---|---|---|
| Flows | `flow:list` `flow:inspect` `flow:graph` `flow:plan` `flow:apply` `flow:rollback` | READ / WRITE (plan = local, apply = WRITE) |
| **Code-first** | `flow:pull` `flow:push` `flow:push-undo` `flow:verify` | pull/verify = READ · push/undo = WRITE (CONFIRM_WRITE, rollback auto si vérification échoue) |
| IR | `ir:import` `ir:validate` | local |
| Compilateur | `compile:validate` `compile:build` `compile:roundtrip` `compile:probe` (+ `dataverse`, `hold`, `restore`) | local / WRITE via probe |
| Solutions | `solution:list` `solution:inspect` `solution:explore` `solution:context` | READ |
| Snapshots | `snapshot:list` `snapshot:create` `snapshot:inspect` `snapshot:diff` `snapshot:restore` | local / WRITE (restore) |
| Workspace | `workspace:index` `workspace:graph` `impact:inspect` `search` | READ |
| Connecteurs | `connector:inspect` `connection:inspect` `connection-reference:list`/`resolve` `environment-variable:list`/`resolve` | READ |
| Briques | `brick:list` `command:list` `maintainability:check` | READ |
| Régression | `regression:all` `regression:matrix` + 15 suites dédiées par brique | local |

Les commandes du registre MCP sont décrites dans la [référence](docs/reference/commands.md).
L'export de solution crée un ZIP local sensible non chiffré : il ne contient
que les personnalisations publiées et ne garantit pas une restauration complète.
`solution.pack` crée aussi un ZIP potentiellement sensible ; ses permissions sont
limitées au propriétaire sur POSIX, mais aucune garantie d'ACL Windows n'est établie.
`solution.import` démarre un import asynchrone après double confirmation ;
son acceptation ne prouve pas sa réussite. Des flows importés peuvent être activés
et des personnalisations unmanaged partagées écrasées, même avec les options
utilisées. `solution.import.status` indique la progression et les dates, sans
déduire le succès ; la table Dataverse utilisée est marquée à usage interne par
Microsoft. Un import vide ainsi que la réimportation et l'installation d'une
webresource synthétique et le réimport d'un optionset global synthétique ont été
vérifiés en live, pas tous les types de composants. `solution.component.publish`
cible une table, un optionset global,
un dashboard ou une webresource via `PublishXml`, jamais une solution entière.
Les couches unmanaged sont partagées ; publier une table peut aussi publier ses
attributs, rubans et formulaires. La suppression avec restauration sur 30 jours
n'est pas disponible.

---

## 9. Qualité — les gates et les preuves

Aucune évolution du noyau ne passe sans :

```bash
npm run check                       # TypeScript strict (tsc --noEmit)
npm run lint                        # oxlint — les erreurs bloquent, les warnings sont une dette suivie
npm run test                        # tests unitaires Vitest (fonction par fonction)
./scripts/matrix-regression.sh      # matrice compilateur : 21/21 exigés
./scripts/regression-all.sh         # toutes les suites locales
```

- Un gate `MISSING` est un échec ; `NOT_APPLICABLE` est réservé aux cas qui ne s'appliquent vraiment pas.
- **Les négatifs sont obligatoires** : chaque brique prouve qu'elle rejette correctement les entrées invalides (branches manquantes, expressions absentes, collisions de noms, paramètres requis…).

### CI GitHub (OPS1)

Deux workflows vivent dans `.github/workflows/` :

- **Gates** (`gates.yml`) — à chaque push et PR, sans aucun secret : `tsc` strict, maintenabilité, matrice compilateur, catalogue d'erreurs, sweep des fixtures, toutes les suites de briques (offline), contrat identité + credential CI. Jobs parallèles.
- **Live** (`live.yml`) — déclenchement manuel uniquement, job unique **séquentiel** : `whoami` de preuve sans affichage de son résultat, Dataverse, cache workspace et flows réels. La boucle code-first n'est pas disponible : toute valeur de `confirm` autre que `no` provoque un échec avant accès live.

Le live s'authentifie en mode délégué (D7) : un refresh token est échangé contre un token frais **à chaque exécution**, rien n'est persisté sur disque. Pour provisionner :

```bash
./scripts/ci-auth-acquire.sh   # ouvre le navigateur, imprime les 3 valeurs — rien n'est écrit sur disque
```

Puis coller les trois valeurs dans *Settings → Secrets and variables → Actions* : `OPERATOR_REFRESH_TOKEN`, `OPERATOR_CI_CLIENT_ID`, `AZURE_TENANT_ID`. Le refresh token expire si inutilisé (~90 jours, politique du tenant) : relancer le script pour le renouveler.

### État des validations

Les preuves live ci-dessous sont historiques ; elles ne valident pas la configuration de régression actuelle.

| Domaine | Résultat |
|---|---|
| Compilation TypeScript (`tsc --noEmit`) | ✅ PASS |
| **Matrice compilateur** (validate · build · shape · dependencies · roundtrip · negative) | ✅ **21 / 21 PASS** |
| Round-trip sémantique IR ↔ Power Automate | ✅ PASS (equivalence vérifiée) |
| Import IR de la suite de référence (**46 flows**) | ⚠️ Validation live historique ; les mesures détaillées ne sont pas publiées et cette ligne ne valide pas la configuration actuelle |
| Flow de référence | ⚠️ Baseline du flow de test configuré à établir ; les mesures historiques ne sont pas réutilisées |
| Écritures live et restauration | ⚠️ Les preuves historiques ne valident pas la configuration actuelle ; aucune écriture live n'est autorisée par cette suite |
| Indexation workspace et graphe d'impact | ⚠️ Validation live historique ; métriques d'environnement omises |
| Tests locaux et contrôles statiques | ✅ Résultats courants consignés dans `PROJET.md` ; validation Windows non effectuée |
| **Boucle code-first live** (`flow pull → edit → push → verify → undo`) | ⚠️ Désactivée dans le workflow tant que la restauration après échec n'est pas garantie |

### Limites assumées (dites, jamais cachées)

- Le produit reste aujourd'hui un **CLI / noyau d'ingénierie** : l'interface graphique unifiée n'est pas encore construite.
- La couverture live Microsoft est partielle : certains cas de la matrice sont `LOCAL_ONLY` et attendent des preuves live supplémentaires.
- Les compteurs de régression sont des **baselines d'environnement**, pas des limites du produit.

---

## 10. Décisions d'architecture

Actées le 2026-11-28 ; le détail des tâches et gates vit dans le plan de branche et l'audit (section 12).

| # | Décision | Justification |
|---|---|---|
| **D1** | **Monolithe modulaire à noyau unique**, pas de microservices réseau | Un seul déployable, pas d'orchestration, gates communes ; extraction possible plus tard sans réécriture |
| **D2** | **Auth d'abord** (avant l'UI) : un service d'identité unique, tous les modules passent par lui | L'UI devient le socle d'identification Azure ; jamais d'auth ad hoc dans un module |
| **D3** | **Authoring en YAML** (schéma JSON), pas de DSL TS | Lisible non-dev, générable par IA, diffable git ; le TS reste possible derrière (l'IR est JSON) |
| **D4** | **Power Automate complet avant toute UI** | La valeur est dans la boucle code-first ; l'UI sans elle n'est qu'un portail de plus |
| **D5** | Matrice compilateur + suites de régression = **gate obligatoire** de toute évolution du noyau | Preuve locale avant preuve live, jamais l'inverse |
| **D6** | Erreurs : **catalogue central** avec codes + message lisible + suggestion | Différenciateur produit dès le jour 1 |
| **D7** | **Toute commande exige une authentification à chaque exécution.** Pas de token persisté sur disque côté CLI ; l'UI sera le seul broker de session ; la CI passe par service principal, authentifié à chaque exécution aussi | Posture explicite : aucune credential persistante hors session UI ; chaque exécution traçable à une authentification |

---

## 11. Feuille de route

| Phase | Contenu | Version cible | Statut |
|---|---|---|---|
| **0 — Socle** | Identité deux modes (D7), catalogue d'erreurs (D6), filet anti-régression (D5), CI GitHub, ESLint | `2.4.2.x` | ▶ en cours — A1 ✅ A2 ✅ A3 ✅ A4 ✅ (PR #7) |
| **1 — Power Automate 100 %** | Triggers `Recurrence` + `BusinessEvent`, régression live sur une solution pilote, boucle `flow pull/push/verify` | `2.5.0` | à venir — **priorité** |
| **2 — Modules** | Découpage monolithe modulaire : `core/` · `adapters/` · `services/` · `apps/` (D1) | `2.6.x` | à venir |
| **3 — Code-first** | Authoring YAML (D3), packaging versionné, génération IA derrière les gates | `3.0.0` | à venir — jalon « utilisable au quotidien » |
| **4 — Interface web** | Next.js + React Flow + Monaco : low-code visuel + code, broker d'auth UI (D7), erreurs lisibles | `4.0.0` | à venir |
| **5 — DevOps** | Azure DevOps intégré : pipelines ↔ solutions, promotion UAT/PRD contrôlée | `4.1.0` | à venir |
| **Horizon — MCP** | Noyau exposé en serveur MCP : les agents IA opèrent **à travers** les gates Operator | `2.7.0` | **livré** (v1) |

### Étapes détaillées (une branche `feature/<étape>` par étape, une PR par étape, `Closes #N`)

| Étape | Contenu | Statut | PR |
|---|---|---|---|
| A1 | Service d'identité deux modes (D7) | ✅ fait | #1 |
| A2 | Catalogue d'erreurs (D6) + durcissement validateur + sweep | ✅ fait | #4 |
| A3 | Brique `core.response` | ✅ fait | #6 |
| A4 | Cœur utilitaire `core/fields.ts` + brique `powerautomate.childFlow` (32 usages) | ✅ fait | #7 |
| A5 | Régression live sur une solution pilote : 0 `Response`/`Workflow` opaques | à faire | — |
| A6 | Décisions politique : `DeleteRecord` bloqué, `aibuilderpredict`, `Expression` | à faire (décision Alexis) | — |
| OPS1 | CI GitHub (verdict lu à chaque session, AGENTS §5) | à faire | — |
| OPS2 | ESLint en gate pre-commit | à faire | — |
| A7 | Trigger `core.recurrenceTrigger` → matrice 21/21 | à faire | — |
| A8 | Trigger `dataverse.businessEventTrigger` → matrice 22/22 | à faire | — |
| A9 | Boucle code-first CLI : `flow pull / push / verify` | à faire | — |
| A10 | Workspace : `category=TEST` sur le flow de test | à faire | — |

**Traçage GitHub** : la roadmap est tracée en **issues** — un epic par phase (#11 Phase 0 · #15 Phase 1 · #17 Phase 2 · #21 Phase 3 · #23 Phase 4 · #41 Phase 5 · #43 Horizon MCP), une sous-issue par étape (hiérarchie parent/enfant), la version de chaque tâche majeure dans son titre (`[A5 · v2.4.5] …`). Manifeste local : `.vibe/plans/roadmap-issues.json` (numéros d'issues + points de version). Le **Project** (créé côté UI) regroupe ces issues.

Séquencement : la phase 1 est **la** priorité (la boucle code-first est le cœur de la valeur) ; `2.5.0` est le premier jalon « utilisable au quotidien ».

---

## 12. Versions et audit

| Version | Contenu |
|---|---|
| `2.4.1.8.2` | Baseline validée : matrice 18/18, round-trip sémantique, probe live avec restore exact, workspace/impact, snapshots, HOLD, politique d'artefacts. |
| `2.4.1.8.2+mac` (2026-11-28) | Scripts macOS natifs (`scripts/*.sh`) ; fixtures recréées ; cartographies (repo + solution pilote) ; plan produit Jupiter. |
| `2.4.1.8.x` (2026-11-28 →) | Tranches A1–A4 : identité (D7), catalogue 38 codes (D6), cache etag-first, `core.response`, `core/fields` + `childFlow` ; matrice 20/20 ; sweep 54 ; filet 22 suites. |
| **`2.5.0` (jalon)** | **« Utilisable au quotidien »** — Phase 0 + 1 closes : A5 régression live (0 opaque), A6 D8 (legacy Expression lisible, 42 codes), A7 Recurrence (matrice 21/21), A8 reporté, A9 boucle code-first `pull/push/verify/undo` (write prouvé live, restore bit-exact), A10 catégories de flows (TEST exclu de l'impact métier) ; filet **26 suites**. |
| `2.5.1` (2026-11-29) | Phase C close : `dataverse.businessEventTrigger` (matrice 23/23), C1 connection references end-to-end (`connection:list`, authoring `connections:`, refs préservées au push), `aibuilder.runCustomPrompt`, règles de nommage `[code solution] - [rôle]`, `connector:scaffold`, CI GitHub Actions (matrix + regression + auth via secrets). |
| **`2.6.0`** | **Phase D — documentation** : `npm run docs:reference` génère `docs/reference/bricks.md` + `commands.md` **depuis les registres réels** (zéro divergence possible), guide d'authoring complet (`docs/reference/authoring.md`), README v4. |
| **`2.7.0`** | **Phase M — le pont IA (MCP v1)** : serveur MCP stdio (`npm run mcp`) qui expose `operator_list` + `operator_run` **à travers `runCommand`** — le même chef de gare que le CLI : policy WRITE/CRITICAL, CommandResult (D9), contexte D7. L'IA refuse comme le CLI refuse. Filet : `regression:mcp` (12 assertions offline, spawn stdio réel, 2 négatifs). M2 clos : **0 cycle runtime** (audit rejoué). |
| **`2.7.1`** | **Phase M — l'humain garde la main** : **elicitation MCP** (un WRITE déclenche une demande de confirmation dans le client ; refus/annulation/client sans support = `WRITE_CONFIRMATION_DENIED`, fail-safe) + **auth déléguée D7** (`OPERATOR_ACCESS_TOKEN` en env du serveur : zéro popup, expiration du claim `exp`, rien sur disque) + registre auto-descriptif (`operator_help`, `operator.whoami`, 37 commandes, help/exemple par commande). Filet MCP : 18 assertions, 2 clients spawnés (dont un avec token délégué). |
| **`2.7.2`** | **Phase M — budget de sortie** : `operator_run` accepte `maxChars` (défaut 30 000) — au-delà, réponse tronquée honnêtement (`truncated: true`, `totalChars`, `preview`, `hint`) : le contexte de l'IA survit aux gros résultats (workspace 46 flows ≈ 100+ KB). Droits du projet : **© Alexis Santos, tous droits réservés** (LICENSE, package.json, README). |

**Schéma de version** : `2.4.T.P(.S)` — **T = n° global de tâche majeure** (A1=2.4.1 … A10=2.4.10, OPS1=2.4.11, …, deux chiffres OK), **P = point** (petite tâche dans la tâche majeure, ex. `2.4.4.4` = A4 point 4), S = sous-point si besoin. Chaque tâche majeure mergée = bump T + tag ; chaque point = bump P. Chaque phase clôturée = release (merge par le maître seul) ; majeure/mineure réservées aux refontes (UI → `4.x`). Baselines de régression obligatoires par version (D5).

### Journal de bord

- **2026-11-28** — Ouverture du repo : init (noyau, scripts de régression .sh/.ps1, README, ARCHITECTURE). Prochaine session : Phase 0 (identité) + Phase 1 (briques `Response` / child flow).

---

## 13. FAQ

**Pourquoi ne pas simplement utiliser le Maker Portal ?**
Le Maker Portal est excellent pour explorer, exécrable pour opérer : les clics ne se versionnent pas, ne se relisent pas, ne se testent pas et se perdent. Operator ne le remplace pas pour l'exploration — il remplace le « je dois refaire 57 clics et je ne peux pas prouver que rien n'a cassé ».

**Pourquoi `deleteRow` est bloqué ?**
Parce qu'une suppression en masse sur un environnement réel est le geste le plus cher de la plateforme. Le compilateur ne le compile pas ; tant qu'il n'y a pas un pattern de sécurité éprouvé pour les suppressions (aujourd'hui : HOLD + restore exact), la brique n'existe pas.

**Pourquoi s'authentifier à chaque exécution ? C'est pénible.**
C'est le prix d'une posture : aucune credential ne dort sur un disque, chaque geste est traçable à une authentification. Le CLI authentifie à chaque exécution ; la future UI fera disparaître la friction (login unique, session injectée au noyau — D7).

**C'est quoi exactement « l'IR » ?**
La représentation intermédiaire en graphe dans laquelle chaque flow est importé. Tout passe par elle : validation, compilation, round-trip, analyse d'impact, IA. C'est la garantie que le mode visuel, le mode code et l'IA éditent **le même document** avec **les mêmes gardes-fous**.

**Une IA peut-elle écrire des flows ?**
Oui — et c'est un objectif de conception : toute sortie d'IA est un IR soumis aux mêmes gates (validate → matrix). Un IR généré par IA est accepté ou rejeté avec un message lisible, jamais écrit en silence.

---

## 14. Documentation

| Document | Rôle |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | Architecture cible : un cœur, trois clients ; IR versionnée ; UI recommandée |
| [docs/reference/bricks.md](docs/reference/bricks.md) | **Généré** — catalogue des 38 briques depuis le registre réel (`npm run docs:reference`) |
| [docs/reference/commands.md](docs/reference/commands.md) | **Généré** — catalogue des commandes avec leur effect (READ/WRITE/CRITICAL) |
| [docs/reference/authoring.md](docs/reference/authoring.md) | **Maintenu** — guide complet : créer un flow de A à Z, modifier un flow existant, connection references, scaffold de connecteur, gates |

---

## 15. Brancher le MCP — utiliser Operator depuis une IA

Operator s'expose en **serveur MCP stdio** (`npm run mcp` — `src/cli/mcp-cli.ts`). Tout client MCP (Vibe, Claude Desktop, Cursor, Claude Code…) le lance comme un processus et lui parle JSON-RPC. L'IA obtient alors **3 tools** :

| Tool | Rôle |
|---|---|
| `operator_list` | Les 37 commandes avec leur effect (READ/WRITE/CRITICAL) — depuis le registre réel |
| `operator_help` | **Explique une commande AVANT de l'appeler** : forme d'entrée exacte, exemple copiable, confirmations requises, dispo via MCP ou CLI-only |
| `operator_run` | Exécute une commande — **le même chef de gare que le CLI** (`runCommand`) : policy WRITE/CRITICAL, réponse `CommandResult`, contexte D7 |

```
IA → operator_list          → 37 commandes avec effect
IA → operator_help          → forme d'entrée + exemple copiable
IA → operator_run (READ)    → exécution immédiate
IA → operator_run (WRITE)   → **elicitation MCP : l'HUMAIN confirme dans son client** (accept/decline)
                              refus → WRITE_CONFIRMATION_DENIED — jamais d'écriture tacite
1er appel live sans token   → popup Azure (D7 direct, SSO) → token en mémoire uniquement
auth déléguée (D7)          → OPERATOR_ACCESS_TOKEN (JWT) en env du serveur :
                              zéro popup, expiration lue du claim `exp`, rien sur disque
gros résultat               → budget de sortie : maxChars (défaut 30 000) — tronqué
                              honnêtement (truncated + totalChars + preview + hint) :
                              le contexte de l'IA survit aux workspaces de 46 flows
```

Les tools **offline** (`operator_list`, `operator_help`, `brick.list`, `ir.validate`, `compile.validate`) fonctionnent **sans authentification** — la plomberie se teste sans se connecter.

### 15.1 La commande à déclarer

⚠️ **Piège** : `npx tsx …` résout `tsx` selon le cwd du client (souvent le home) → échec. Pointez `node` directement sur les binaires du repo :

```bash
node <repo>/node_modules/tsx/dist/cli.mjs <repo>/src/cli/mcp-cli.ts
```

(`<repo>` = `/Users/alexissantos/Documents/PowerPlatformOperator` sur le Mac d'Alexis — adaptez à votre clone. Prérequis : Node ≥ 20 et `npm install` dans le repo.)

### 15.2 Vibe

Une commande shell :

```bash
vibe mcp add power-operator --transport stdio \
  --command node \
  --arg <repo>/node_modules/tsx/dist/cli.mjs \
  --arg <repo>/src/cli/mcp-cli.ts
```

Ou en config (`~/.vibe/config.toml` pour global, `.vibe/config.toml` du projet pour local) :

```toml
[[mcp_servers]]
name = "power-operator"
transport = "stdio"
command = "node"
args = [
  "<repo>/node_modules/tsx/dist/cli.mjs",
  "<repo>/src/cli/mcp-cli.ts",
]
```

Vérification : `/mcp` dans Vibe → statut `stdio` + les 3 tools listés.

### 15.3 Claude Desktop et Cursor

```json
{
  "mcpServers": {
    "power-operator": {
      "command": "node",
      "args": [
        "<repo>/node_modules/tsx/dist/cli.mjs",
        "<repo>/src/cli/mcp-cli.ts"
      ]
    }
  }
}
```

(Claude Desktop : `claude_desktop_config.json` · Cursor : `~/.cursor/mcp.json` · Claude Code : `claude mcp add`.)

### 15.4 Test de recette

Une phrase suffit — l'IA doit enchaîner toute seule :

> « liste les flows de ma solution et montre-moi celui de test »

Séquence attendue : `operator.whoami` (identité) → `flow.list` → `flow.inspect`. Et le négatif : demandez une écriture sans confirmer — l'IA doit **refuser proprement** (`WRITE_CONFIRMATION_REQUIRED`) et vous demander la confirmation, jamais la passer en silence.

### 15.5 Plugin projet (expérimental) et enregistrement réel

Le repo embarque un **plugin Vibe projet** : `.vibe/plugins/power-operator/` (plugin.json + mcp.json + lanceur). Une session Vibe ouverte sur le repo est censée monter le plugin automatiquement — **vérifié : le plugin se monte et `${PLUGIN_ROOT}` s'étend**, mais en mode headless (`vibe -p`) le serveur MCP n'est pas démarré ; à confirmer en session interactive/Desktop (`/mcp`).

La voie **fiable et vérifiée** (utilisée sur le Mac d'Alexis) :

```bash
vibe mcp add power-operator --transport stdio \
  --command node \
  --arg <repo>/.vibe/plugins/power-operator/server/launch.mjs
```

Preuve d'enregistrement : une session `vibe -p` sur le repo voit les 3 tools `mcp_power_operator.operator_list`, `.operator_help`, `.operator_run`. (Un appel réel en headless est refusé faute d'approbation possible — normal ; en session interactive, l'approbation est demandée à l'humain, en cohérence avec l'elicitation.)

### 15.6 Feuille de route MCP

- Fait : elicitation (confirmation humaine) · auth déléguée D7 · budget de sortie · plugin projet.
- Reste : vérifier le plugin en session interactive · auth déléguée fournie par l'UI broker.

---

## Droits et licence

**Copyright © 2026 Alexis Santos — tous droits réservés** (voir [LICENSE](LICENSE)).

Ce projet est la propriété d'Alexis Santos, développé sous son nom propre. La licence publique définitive (choix du texte et des droits accordés) sera établie par lui au moment de la publication du projet ; en attendant, toute reproduction, distribution, modification ou exploitation est interdite sans son autorisation écrite.

---

> *Operator réussit si un ingénieur Power Platform passe moins de temps à naviguer entre des interfaces, et plus de temps à comprendre et changer la plateforme — en sécurité.*
