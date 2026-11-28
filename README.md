# PowerPlatform Operator

> **Le control plane unifiÃ© de la Power Platform.** Un noyau robuste, des services qui s'y branchent, une seule interface â pour les dÃ©veloppeurs comme pour les non-dÃ©veloppeurs.

![Version](https://img.shields.io/badge/version-2.4.1.8.2-blue?style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-strict%20%2F%20ES2022-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Node](https://img.shields.io/badge/Node.js-%E2%89%A5%2020-339933?style=flat-square&logo=node.js&logoColor=white)
![Plateformes](https://img.shields.io/badge/plateformes-macOS%20%C2%B7%20Windows-lightgrey?style=flat-square)
![Statut](https://img.shields.io/badge/statut-noyau%20valid%C3%A9-success?style=flat-square)

**Power Automate au code-first, en sÃ©curitÃ©.** Operator transforme la plateforme la plus cliquÃ©e du monde Microsoft en quelque chose qui se lit, s'Ã©crit, se compile, se pousse et se vÃ©rifie â comme du vrai logiciel.

| | |
|---|---|
| **Ce que c'est** | Un noyau TypeScript (IR + compilateur + sÃ©curitÃ©) qui opÃ¨re Power Automate et Dataverse par la ligne de commande |
| **Ce qu'il remplace** | Les allers-retours entre Maker Portal, Admin Center, XrmToolBox et les scripts jetables |
| **Ce qu'il n'est pas** | Un clone du designer Microsoft â Operator a son propre modÃ¨le, plus strict et plus sÃ»r |
| **Statut** | Socle dur validÃ© : le produit graphique se construit par-dessus |

---

## Sommaire

1. [Les trois douleurs que Operator tue](#1-les-trois-douleurs-que-operator-tue)
2. [Operator en une minute (exemples)](#2-operator-en-une-minute-exemples)
3. [Architecture Jupiter](#3-architecture-jupiter)
4. [L'IR â le pivot de tout](#4-lir--le-pivot-de-tout)
5. [Le compilateur](#5-le-compilateur)
6. [La philosophie sÃ©curitÃ©](#6-la-philosophie-sÃ©curitÃ©)
7. [DÃ©marrage rapide](#7-dÃ©marrage-rapide)
8. [Les commandes](#8-les-commandes)
9. [QualitÃ© â les gates et les preuves](#9-qualitÃ©--les-gates-et-les-preuves)
10. [DÃ©cisions d'architecture](#10-dÃ©cisions-darchitecture)
11. [Feuille de route](#11-feuille-de-route)
12. [Versions et audit](#12-versions-et-audit)
13. [FAQ](#13-faq)
14. [Documentation](#14-documentation)

---

## 1. Les trois douleurs que Operator tue

| Douleur | RÃ©ponse Operator |
|---|---|
| ð± **Ãcrire un flow Ã  la main = des heures de clics.** Un lien brisÃ© Ã  la 57e action, et on recommence. | Authoring code-first (YAML) et gÃ©nÃ©ration assistÃ©e par IA : on Ã©crit, Operator compile, valide, pousse et relit. |
| ðï¸ **Power Automate perd le travail.** Bugs d'Ã©criture, rechargements, tout Ã  la poubelle. | Tout est local d'abord : autosave, validation locale, snapshots. Rien ne se perd jamais. |
| ð¤¬ **Les messages d'erreur sont illisibles.** Â« Bad request Â» sans autre indice. | Chaque erreur Operator est structurÃ©e : code, message lisible, action concernÃ©e, correction proposÃ©e. |

> **Le critÃ¨re de rÃ©ussite du produit** : Ã©crire un flow en minutes (fichier ou IA), le pousser, le tester â et ne jamais perdre une modification, ne jamais voir un message d'erreur illisible.

---

## 2. Operator en une minute (exemples)

*Trois sessions typiques â sorties illustratives, les commandes sont rÃ©elles.*

**Lire un flow live comme un graphe, pas comme du JSON :**

```bash
FLOW_ID=08a1f2cd-... npm run flow:inspect

#  Flow "Update Demand Status"
#  62 nÅuds Â· 144 arÃªtes Â· 0 opaque
#  Trigger   : Dataverse â row changed (demands)
#  Actions   : Get Row, Update Row, Condition, Scope Ã3, Terminate
#  Writes    : demands (1 table)  â CONFIRM_WRITE requis pour tout apply
```

**Compiler un IR et prouver le round-trip :**

```bash
IR_FILE=examples/compiler-hello.json npm run compile:roundtrip

#  validate  â (3 warnings, 0 error)
#  build     â definition.json â output/compiler/
#  roundtrip â equivalent: true   â l'aller-retour ne perd rien
```

**La suite de rÃ©gression complÃ¨te, avant chaque push :**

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

Un **noyau massif** (OperatorCore) autour duquel orbitent des **lunes** (modules de service). Chaque lune dÃ©pend du noyau, jamais d'une autre lune :

```mermaid
flowchart TB
    JUP["JUPITER â OperatorCore<br/>identitÃ© Â· contexte Â· IR Â· compilateur<br/>sÃ©curitÃ© Â· rÃ©solution Â· registre Â· workspace"]
    UI["Interface (Ã  venir)<br/>consomme le registre du noyau"]
    PA["Power Automate<br/>prioritÃ© absolue"]
    DV["Dataverse<br/>tables, donnÃ©es"]
    APPS["Power Apps"]
    PAGES["Power Pages"]
    ADMIN["Power Platform Admin<br/>envs, DLP, capacitÃ©"]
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

**RÃ¨gles d'orbite (non nÃ©gociables)** :

1. Une lune ne parle qu'au noyau et Ã  l'API Microsoft de son domaine â jamais Ã  une autre lune.
2. Le noyau ne connaÃ®t pas les lunes : il expose identitÃ©, contexte, sÃ©curitÃ© et registre ; les lunes s'enregistrent.
3. Un service externe se connecte via le registre ou une lune â jamais en court-circuitant le noyau.
4. L'interface consomme le registre de commandes â elle ne sait mÃªme pas quelles lunes existent.

L'implÃ©mentation actuelle est un **monolithe modulaire** (un seul dÃ©ployable, frontiÃ¨res strictes) : un module peut Ãªtre dÃ©tachÃ© en service sÃ©parÃ© **sans rÃ©Ã©criture**. Le bÃ¢timent : des blocs de 2,5 tonnes (noyau et lunes), et par-dessus des briques de 2 grammes (prompts packs, raccourcis, automatisations) â une brique de 2 grammes ne doit **jamais** faire vaciller un bloc de 2,5 tonnes : c'est le rÃ´le des gates.

---

## 4. L'IR â le pivot de tout

Chaque flow est importÃ© dans une **reprÃ©sentation intermÃ©diaire** (IR) en graphe â nÅuds, arÃªtes de contrÃ´le / conteneur / donnÃ©es â plutÃ´t que manipulÃ© comme du JSON brut :

```text
flow live Microsoft ââimportâââ¶ IR (graphe) ââcompileâââ¶ definition.json ââpushâââ¶ flow live
        â²                        â      â²
        âââââââ read-back âââââââââ      âââ validation locale, analyse d'impact,
                                              round-trip, diff, IA : tout passe par l'IR
```

Pourquoi c'est le pivot :

- **Validation locale** : un flow est vÃ©rifiÃ© avant mÃªme de toucher Microsoft.
- **Round-trip prouvÃ©** : IR â compilÃ© â re-importÃ© = equivalent `true`. L'aller-retour ne perd rien.
- **Analyse d'impact** : le graphe rÃ©pond Ã  Â« qui dÃ©pend de cette colonne ? Â».
- **IA-ready** : toute sortie d'IA est un IR soumis aux mÃªmes gates â jamais Ã©crit en silence.
- **Interface future** : l'Ã©diteur visuel n'Ã©ditera jamais le JSON Dataverse â il Ã©dite l'IR versionnÃ©e (voir [ARCHITECTURE.md](ARCHITECTURE.md)).

---

## 5. Le compilateur

IR â definition Power Automate, brique par brique, chaque brique avec ses six gates (validate Â· build Â· shape Â· dependencies Â· roundtrip Â· negative) :

| CatÃ©gorie | Couvert aujourd'hui |
|---|---|
| **ContrÃ´le** | Condition, Scope, Foreach, Switch, Until, Terminate |
| **DonnÃ©es** | Parse JSON, Initialize/Set/Increment Variable, Append String/Array, Select, Filter Array |
| **Dataverse** | Trigger row-changed, Get/List/Create/Update Row â **deleteRow volontairement bloquÃ©** |
| **Connecteurs natifs** | SharePoint (7 opÃ©rations), Office 365 Users (2), Teams (1) |

Le compilateur couvre **~85 % des types d'actions rÃ©ellement utilisÃ©s** dans la solution pilote. Les briques manquantes (`Response`, child flow, `Recurrence`, `BusinessEvent`) sont planifiÃ©es en prioritÃ© (feuille de route, phase 1).

---

## 6. La philosophie sÃ©curitÃ©

La sÃ©curitÃ© n'est pas une feature d'Operator : c'est **le produit**.

### READ vs WRITE, sans exception

Chaque commande du registre est cataloguÃ©e avec son effet. Toute Ã©criture exige **`CONFIRM_WRITE=YES`** + un snapshot pris avant le geste. `deleteRow` est bloquÃ© au niveau du compilateur â pas dÃ©sactivÃ©, **absent**.

### Le pattern probe (une Ã©criture ne se fait jamais Ã  l'aveugle)

```mermaid
sequenceDiagram
    participant O as OpÃ©rateur
    participant K as Noyau
    participant M as Microsoft (live)
    O->>K: inspect
    K->>M: read (flow)
    O->>K: plan (mutation locale)
    K-->>O: diff Ã  valider
    O->>K: apply (CONFIRM_WRITE=YES)
    K->>M: snapshot avant
    K->>M: write
    K->>M: read-back + verify
    K->>M: restore exact (hash avant/aprÃ¨s identiques)
```

### Authentification Ã  chaque exÃ©cution (dÃ©cision D7)

Aucune credential persistante cÃ´tÃ© CLI : chaque exÃ©cution s'authentifie contre Azure. La future interface sera l'unique broker de session (elle stocke le token et l'injecte aux commandes qu'elle exÃ©cute). Chaque exÃ©cution est traÃ§able Ã  une authentification.

### Artefacts classÃ©s

- **DIAGNOSTIC** : redacted avant persistance â jamais un secret brut dans un diagnostic.
- **RECOVERY** : exact, marquÃ© sensible, pour restaurer.

---

## 7. DÃ©marrage rapide

```bash
# 1. Installer (pnpm recommandÃ© â lockfile fourni ; npm fonctionne aussi)
pnpm install

# 2. VÃ©rifier que le noyau compile (TypeScript strict)
npm run check

# 3. Lancer toute la suite de rÃ©gression locale
./scripts/regression-all.sh              # macOS / Linux (bash)
#   ou, Windows :  npm run regression:all (PowerShell)

# 4. Inspecter un flow rÃ©el (auth Azure Ã  chaque exÃ©cution)
FLOW_ID=<id-du-flow> npm run flow:inspect
FLOW_ID=<id-du-flow> npm run flow:graph
```

**PrÃ©requis** : Node.js â¥ 20 (validÃ© sur v22) Â· un compte Azure avec accÃ¨s Ã  un environnement Dataverse. DÃ©pendances volontairement minimalistes : `@azure/identity`, `typescript`, `tsx`, `@types/node`.

**Variables d'environnement principales** :

| Variable | RÃ´le |
|---|---|
| `DATAVERSE_URL` | URL de l'environnement |
| `FLOW_ID` / `SOLUTION_ID` | Cibles des commandes flow / solution |
| `IR_FILE` | Fichier IR Ã  compiler |
| `CONFIRM_WRITE` | `YES` = autoriser une Ã©criture live (jamais par dÃ©faut) |

---

## 8. Les commandes

`npm run` expose une cinquantaine de commandes ; la liste complÃ¨te et Ã  jour vit dans `package.json` â elle fait foi. Les familles :

| Famille | Commandes `npm run â¦` | Effet |
|---|---|---|
| Flows | `flow:list` `flow:inspect` `flow:graph` `flow:plan` `flow:apply` `flow:rollback` | READ / WRITE (plan = local, apply = WRITE) |
| IR | `ir:import` `ir:validate` | local |
| Compilateur | `compile:validate` `compile:build` `compile:roundtrip` `compile:probe` (+ `dataverse`, `hold`, `restore`) | local / WRITE via probe |
| Solutions | `solution:list` `solution:inspect` `solution:explore` `solution:context` | READ |
| Snapshots | `snapshot:list` `snapshot:create` `snapshot:inspect` `snapshot:diff` `snapshot:restore` | local / WRITE (restore) |
| Workspace | `workspace:index` `workspace:graph` `impact:inspect` `search` | READ |
| Connecteurs | `connector:inspect` `connection:inspect` `connection-reference:list`/`resolve` `environment-variable:list`/`resolve` | READ |
| Briques | `brick:list` `command:list` `maintainability:check` | READ |
| RÃ©gression | `regression:all` `regression:matrix` + 15 suites dÃ©diÃ©es par brique | local |

---

## 9. QualitÃ© â les gates et les preuves

Aucune Ã©volution du noyau ne passe sans :

```bash
npm run check                       # TypeScript strict (tsc --noEmit)
./scripts/matrix-regression.sh      # matrice compilateur : 18/18 exigÃ©s
./scripts/regression-all.sh         # toutes les suites locales
```

- Un gate `MISSING` est un Ã©chec ; `NOT_APPLICABLE` est rÃ©servÃ© aux cas qui ne s'appliquent vraiment pas.
- **Les nÃ©gatifs sont obligatoires** : chaque brique prouve qu'elle **rejette** correctement les entrÃ©es invalides (branches manquantes, expressions absentes, collisions de noms, paramÃ¨tres requisâ¦).

### Ce qui est validÃ© aujourd'hui â prouvÃ© contre du rÃ©el, pas contre des fixtures

| Domaine | RÃ©sultat |
|---|---|
| Compilation TypeScript (`tsc --noEmit`) | â PASS |
| **Matrice compilateur** (validate Â· build Â· shape Â· dependencies Â· roundtrip Â· negative) | â **18 / 18 PASS** |
| Round-trip sÃ©mantique IR â Power Automate | â PASS (equivalence vÃ©rifiÃ©e) |
| Import IR de **46 flows rÃ©els** d'une solution pilote interne | â **46 / 46, zÃ©ro erreur** |
| Flow de rÃ©fÃ©rence | â baseline exacte : 62 nÅuds, 144 arÃªtes, 0 opaque |
| Mutation live contrÃ´lÃ©e (probe `integration.add`) | â Ã©criture Microsoft + read-back + **restore exact vÃ©rifiÃ©** (hash avant/aprÃ¨s identiques) |
| Garde HOLD (gÃ¨le d'un flow live, restore vÃ©rifiÃ©) | â PASS |
| Politique de sÃ©curitÃ© des artefacts (DIAGNOSTIC redacted / RECOVERY exact) | â PASS |
| RÃ©solution de ressources AUTO / INTERACTIVE / EXPLICIT | â PASS |
| Indexation workspace + graphe d'impact | â PASS (46 flows, 111 nÅuds, 432 arÃªtes) |
| Suites de rÃ©gression locales (macOS et Windows) | â PASS |

### Limites assumÃ©es (dites, jamais cachÃ©es)

- Le produit reste aujourd'hui un **CLI / noyau d'ingÃ©nierie** : l'interface graphique unifiÃ©e n'est pas encore construite.
- La couverture live Microsoft est partielle : certains cas de la matrice sont `LOCAL_ONLY` et attendent des preuves live supplÃ©mentaires.
- Les compteurs de rÃ©gression sont des **baselines d'environnement**, pas des limites du produit.

---

## 10. DÃ©cisions d'architecture

ActÃ©es le 2026-11-28 ; le dÃ©tail des tÃ¢ches et gates vit dans le plan de branche et l'audit (section 12).

| # | DÃ©cision | Justification |
|---|---|---|
| **D1** | **Monolithe modulaire Ã  noyau unique**, pas de microservices rÃ©seau | Un seul dÃ©ployable, pas d'orchestration, gates communes ; extraction possible plus tard sans rÃ©Ã©criture |
| **D2** | **Auth d'abord** (avant l'UI) : un service d'identitÃ© unique, tous les modules passent par lui | L'UI devient le socle d'identification Azure ; jamais d'auth ad hoc dans un module |
| **D3** | **Authoring en YAML** (schÃ©ma JSON), pas de DSL TS | Lisible non-dev, gÃ©nÃ©rable par IA, diffable git ; le TS reste possible derriÃ¨re (l'IR est JSON) |
| **D4** | **Power Automate complet avant toute UI** | La valeur est dans la boucle code-first ; l'UI sans elle n'est qu'un portail de plus |
| **D5** | Matrice compilateur + suites de rÃ©gression = **gate obligatoire** de toute Ã©volution du noyau | Preuve locale avant preuve live, jamais l'inverse |
| **D6** | Erreurs : **catalogue central** avec codes + message lisible + suggestion | DiffÃ©renciateur produit dÃ¨s le jour 1 |
| **D7** | **Toute commande exige une authentification Ã  chaque exÃ©cution.** Pas de token persistÃ© sur disque cÃ´tÃ© CLI ; l'UI sera le seul broker de session ; la CI passe par service principal, authentifiÃ© Ã  chaque exÃ©cution aussi | Posture explicite : aucune credential persistante hors session UI ; chaque exÃ©cution traÃ§able Ã  une authentification |

---

## 11. Feuille de route

| Phase | Contenu | Statut |
|---|---|---|
| **0 â Socle** | Service d'identitÃ© Ã  deux modes (auth Ã  chaque exÃ©cution, injection UI) ; catalogue d'erreurs lisibles | â¶ en cours |
| **1 â Power Automate 100 %** | Briques `Response`, child flow, `Recurrence`, `BusinessEvent` ; rÃ©gression Â« solution pilote rÃ©el Â» | Ã  venir â prioritÃ© |
| **2 â Modules** | DÃ©coupage monolithe modulaire : `core/` Â· `adapters/` Â· `services/` Â· `apps/` | Ã  venir |
| **3 â Code-first** | Authoring YAML, `flow pull / push / verify`, packaging versionnÃ©, IA-ready | Ã  venir |
| **4 â Interface web** | Next.js + React Flow + Monaco : mode visuel low-code, mode code, IA, autosave, Global Search | Ã  venir |
| **5 â DevOps** | Azure DevOps intÃ©grÃ© : pipelines â solutions, promotion UAT/PRD contrÃ´lÃ©e | Ã  venir |
| **Horizon â MCP** | Le noyau exposÃ© en serveur MCP : les agents IA opÃ¨rent la plateforme **Ã  travers** les gates Operator | exploratoire |

SÃ©quencement : la phase 1 est **la** prioritÃ© (la boucle code-first est le cÅur de la valeur) ; la phase 3 est le premier jalon Â« utilisable au quotidien Â».

---

## 12. Versions et audit

| Version | Contenu |
|---|---|
| `2.4.1.8.2` | Baseline validÃ©e : matrice 18/18, round-trip sÃ©mantique, probe live avec restore exact, workspace/impact, snapshots, HOLD, politique d'artefacts. |
| `2.4.1.8.2+mac` (2026-11-28) | Scripts macOS natifs (`scripts/*.sh`) ; fixtures recrÃ©Ã©es ; cartographies (repo + solution pilote) ; plan produit Jupiter. |

Le versionnement suit `majeure.mineur.corrective` avec baselines de rÃ©gression obligatoires par version.

### Journal de bord

- **2026-11-28** â Ouverture du repo : init (noyau, scripts de rÃ©gression .sh/.ps1, README, ARCHITECTURE). Prochaine session : Phase 0 (identitÃ©) + Phase 1 (briques `Response` / child flow).

---

## 13. FAQ

**Pourquoi ne pas simplement utiliser le Maker Portal ?**
Le Maker Portal est excellent pour explorer, exÃ©crable pour opÃ©rer : les clics ne se versionnent pas, ne se relisent pas, ne se testent pas et se perdent. Operator ne le remplace pas pour l'exploration â il remplace le Â« je dois refaire 57 clics et je ne peux pas prouver que rien n'a cassÃ© Â».

**Pourquoi `deleteRow` est bloquÃ© ?**
Parce qu'une suppression en masse sur un environnement rÃ©el est le geste le plus cher de la plateforme. Le compilateur ne le compile pas ; tant qu'il n'y a pas un pattern de sÃ©curitÃ© Ã©prouvÃ© pour les suppressions (aujourd'hui : HOLD + restore exact), la brique n'existe pas.

**Pourquoi s'authentifier Ã  chaque exÃ©cution ? C'est pÃ©nible.**
C'est le prix d'une posture : aucune credential ne dort sur un disque, chaque geste est traÃ§able Ã  une authentification. Le CLI authentifie Ã  chaque exÃ©cution ; la future UI fera disparaÃ®tre la friction (login unique, session injectÃ©e au noyau â D7).

**C'est quoi exactement Â« l'IR Â» ?**
La reprÃ©sentation intermÃ©diaire en graphe dans laquelle chaque flow est importÃ©. Tout passe par elle : validation, compilation, round-trip, analyse d'impact, IA. C'est la garantie que le mode visuel, le mode code et l'IA Ã©ditent **le mÃªme document** avec **les mÃªmes gardes-fous**.

**Une IA peut-elle Ã©crire des flows ?**
Oui â et c'est un objectif de conception : toute sortie d'IA est un IR soumis aux mÃªmes gates (validate â matrix). Un IR gÃ©nÃ©rÃ© par IA est acceptÃ© ou rejetÃ© avec un message lisible, jamais Ã©crit en silence.

---

## 14. Documentation

| Document | RÃ´le |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | Architecture cible : un cÅur, trois clients ; IR versionnÃ©e ; UI recommandÃ©e |

---

> *Operator rÃ©ussit si un ingÃ©nieur Power Platform passe moins de temps Ã  naviguer entre des interfaces, et plus de temps Ã  comprendre et changer la plateforme â en sÃ©curitÃ©.*
