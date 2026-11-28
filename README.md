# PowerPlatform Operator

> **Le control plane unifié de la Power Platform.** Un noyau robuste, des services qui s'y branchent, une seule interface pour les développeurs comme pour les non-développeurs.

**Version :** `2.4.1.8.2` · **Statut :** noyau compilateur validé, fondation opérationnelle éprouvée, mutation live contrôlée démontrée. Le produit graphique multi-services se construit par-dessus.

---

## 1. La vision

Le travail sur la Power Platform est aujourd'hui éparpillé entre le Maker Portal, l'Admin Center, Power Automate, les interfaces Dataverse, XrmToolBox et une myriade de scripts. **Operator ne clone aucun de ces outils** : il expose les capacités opérationnelles les plus précieuses à travers **un modèle unique, un contexte unique, une politique de sécurité unique et une interface automatisable**.

Objectif : qu'un ingénieur Power Platform passe moins de temps à naviguer entre des interfaces déconnectées, et plus de temps à comprendre et modifier la plateforme — **en sécurité**.

Les trois douleurs que Operator tue :

1. **Écrire un flow à la main = des heures de clics.** → authoring code-first (YAML) et génération assistée par IA : on écrit, Operator compile, valide, pousse et relit.
2. **Power Automate perd le travail** (bugs d'écriture, rechargements). → tout est local d'abord : autosave, validation locale, rien ne se perd jamais.
3. **Les messages d'erreur sont illisibles.** → chaque erreur Operator est structurée : code, message lisible, action concernée, correction proposée.

---

## 2. Architecture Jupiter

Un **noyau massif** autour duquel orbitent des **lunes** (modules de service) — chaque lune dépend du noyau, jamais d'une autre lune.

```text
                    ┌─────────────────────────────────┐
                    │        JUPITER — OperatorCore     │
                    │  identité · contexte · IR ·       │
                    │  compilateur · sécurité ·         │
                    │  résolution · registre (contrat)  │
                    │  workspace / index                │
                    └─────────────────────────────────┘
                       ↑ chaque lune dépend du noyau, jamais des autres
       ┌───────────┬──┴────────┬───────────┬───────────┐
   Power       Dataverse    Power       Power      Power Platform
   Automate    (tables,     Apps        Pages      Admin (envs,
   (priorité    données)    (canvas,    (portails)  DLP, capacité)
    absolue)                 model-driven)
```

**Règles d'orbite (non négociables)** : une lune ne parle qu'au noyau et à l'API Microsoft de son domaine ; le noyau ne connaît pas les lunes (elles s'enregistrent) ; l'interface consomme le registre de commandes du noyau. L'implémentation actuelle est un **monolithe modulaire** (un seul déployable, frontières strictes) — un module peut être détaché en service séparé sans réécriture.

Décisions et plan détaillé : [PROJET.md](PROJET.md) · Architecture cible : [ARCHITECTURE.md](ARCHITECTURE.md)

---

## 3. L'IR — le pivot de tout

Chaque flow est importé dans une **représentation intermédiaire** en graphe (nœuds, arêtes de contrôle / conteneur / données) plutôt que manipulé comme du JSON brut. C'est le pivot de tout : validation, analyse de dépendances, compilation, round-trip, comparaison d'environnements, IA. Le futur éditeur visuel ne touchera jamais le JSON Dataverse directement — il édite l'IR versionnée (voir [ARCHITECTURE.md](ARCHITECTURE.md)).

---

## 4. Ce qu'Operator sait faire

### Flux (Power Automate)
Lister, inspecter, construire le graphe, planifier une mutation locale, appliquer **sous confirmation**, annuler (rollback), snapshots, dérivations de diagnostic, diffs sémantiques et bruts, restauration avec safety-snapshot.

### Compilateur IR → Power Automate
Contrôle : Condition, Scope, Foreach, Switch, Until, Terminate. Données : Parse JSON, Initialize/Set/Increment Variable, Append String/Array, Select, Filter Array. Dataverse : row-changed trigger, Get/List/Create/Update Row (**deleteRow volontairement bloqué**). Connecteurs natifs : SharePoint (7 opérations), Office 365 Users (2), Teams (1) — chacun avec gates validate/build/shape/dependencies/roundtrip/negative.

### Sécurité et sûreté (le cœur de la philosophie)
- **READ vs WRITE** : chaque commande est cataloguée avec son effet ; les écritures exigent `CONFIRM_WRITE=YES` + snapshot.
- **Pattern probe** : inspecter → planifier → valider → snapshotter → écrire → relire (read-back) → vérifier → restaurer exactement.
- **Authentification à chaque exécution** (décision D7) : aucune credential persistante côté CLI ; l'interface sera l'unique broker de session.
- **Artefacts classés** : DIAGNOSTIC (redacted avant persistance) vs RECOVERY (exact, marqué sensible) — jamais de secret brut dans un diagnostic.

### Workspace et impact
Index multi-solutions, graphe de relations (READS / USES / CALLS / WRITES / TRIGGERS_ON / DELETES), impact inverse (« qui dépend de cette colonne ? »), comparaison d'environnements à venir.

---

## 5. Démarrage rapide

```bash
# 1. Installer (pnpm recommandé — lockfile fourni ; npm fonctionne aussi)
pnpm install

# 2. Vérifier que le noyau compile (TypeScript strict)
npm run check

# 3. Lancer toute la suite de régression locale
./scripts/regression-all.sh            # macOS / Linux (bash)
#   ou, Windows :  npm run regression:all   (PowerShell)

# 4. Inspecter un flow réel (auth Azure à chaque exécution)
FLOW_ID=<id-du-flow> npm run flow:inspect
FLOW_ID=<id-du-flow> npm run flow:graph

# 5. Compiler un IR local
IR_FILE=<fichier-ir.json> npm run compile:validate
IR_FILE=<fichier-ir.json> npm run compile:build      # → output/compiler/definition.json
IR_FILE=<fichier-ir.json> npm run compile:roundtrip  # → equivalent: true
```

**Prérequis** : Node.js ≥ 20 (validé sur v22), un compte Azure avec accès à un environnement Dataverse. Dépendances volontairement minimalistes : `@azure/identity`, `typescript`, `tsx`, `@types/node`.

**Variables d'environnement principales** : `DATAVERSE_URL` (URL de l'environnement), `FLOW_ID`, `SOLUTION_ID`, `IR_FILE`, `CONFIRM_WRITE=YES` (obligatoire pour toute écriture live).

---

## 6. Les commandes (extrait)

`npm run` expose une cinquantaine de commandes ; les familles principales :

| Famille | Commandes `npm run …` |
|---|---|
| Flows | `flow:list` `flow:inspect` `flow:graph` `flow:plan` `flow:apply` `flow:rollback` |
| IR | `ir:import` `ir:validate` |
| Compilateur | `compile:validate` `compile:build` `compile:roundtrip` `compile:probe` (+ `dataverse`, `hold`, `restore`) |
| Solutions | `solution:list` `solution:inspect` `solution:explore` `solution:context` |
| Snapshots | `snapshot:list` `snapshot:create` `snapshot:inspect` `snapshot:diff` `snapshot:restore` |
| Workspace | `workspace:index` `workspace:graph` `impact:inspect` `search` |
| Connecteurs | `connector:inspect` `connection:inspect` `connection-reference:list`/`resolve` `environment-variable:list`/`resolve` |
| Régression | `regression:all` `regression:matrix` + 15 suites dédiées par brique |

La liste complète et à jour vit dans `package.json` — elle fait foi.

---

## 7. Qualité — les gates

Aucune évolution du noyau ne passe sans :

```bash
npm run check                       # TypeScript strict (tsc --noEmit)
./scripts/matrix-regression.sh      # matrice compilateur : 18/18 exigés
./scripts/regression-all.sh         # toutes les suites locales
```

Un gate `MISSING` est un échec ; `NOT_APPLICABLE` est réservé aux cas qui ne s'appliquent vraiment pas. **Les négatifs sont obligatoires** : chaque brique doit prouver qu'elle **rejette** correctement les entrées invalides (branches manquantes, expressions absentes, collisions de noms, paramètres requis…). Chaque brique de 2 grammes ne doit jamais faire vaciller un bloc de 2,5 tonnes : c'est le rôle des gates.

### Ce qui est validé aujourd'hui

Le noyau est **prouvé contre du réel**, pas seulement contre des fixtures :

| Domaine | Résultat |
|---|---|
| Compilation TypeScript (`tsc --noEmit`) | ✅ PASS |
| **Matrice compilateur** (validate · build · shape · dependencies · roundtrip · negative) | ✅ **18 / 18 PASS** |
| Round-trip sémantique IR ↔ Power Automate | ✅ PASS (equivalence vérifiée) |
| Import IR de **46 flows réels** d'une solution pilote interne | ✅ **46 / 46, zéro erreur** |
| Flow de référence | ✅ baseline exacte : 62 nœuds, 144 arêtes, 0 opaque |
| Mutation live contrôlée (probe `integration.add`) | ✅ écriture Microsoft + read-back + **restore exact vérifié** |
| Garde HOLD (gèle d'un flow live, restore vérifié) | ✅ PASS |
| Politique de sécurité des artefacts (DIAGNOSTIC redacted / RECOVERY exact) | ✅ PASS |
| Résolution de ressources AUTO / INTERACTIVE / EXPLICIT | ✅ PASS |
| Indexation workspace + graphe d'impact | ✅ PASS |
| Suites de régression locales (macOS et Windows) | ✅ PASS |

Le compilateur couvre actuellement **~85 % des types d'actions réellement utilisés** dans la solution pilote. Les briques manquantes (`Response`, child flow, `Recurrence`, `BusinessEvent`) sont planifiées en priorité (voir la feuille de route).

### Limites assumées

- Le produit reste aujourd'hui un **CLI / noyau d'ingénierie** : l'interface graphique unifiée n'est pas encore construite.
- La couverture live Microsoft est partielle : certains cas de la matrice sont `LOCAL_ONLY` et attendent des preuves live supplémentaires.
- Les compteurs de régression sont des **baselines d'environnement**, pas des limites du produit.

---

## 8. Feuille de route

Plan exécutable détaillé (tâches, fichiers, gates) : [PROJET.md](PROJET.md).

| Phase | Contenu | Statut |
|---|---|---|
| **0 — Socle** | Service d'identité à deux modes (auth à chaque exécution, injection UI) ; catalogue d'erreurs lisibles | ▶ en cours |
| **1 — Power Automate 100 %** | Briques `Response`, child flow, `Recurrence`, `BusinessEvent` ; régression « solution pilote réel » | à venir — priorité |
| **2 — Modules** | Découpage monolithe modulaire : `core/` · `adapters/` · `services/` · `apps/` | à venir |
| **3 — Code-first** | Authoring YAML, `flow pull / push / verify`, packaging versionné, IA-ready | à venir |
| **4 — Interface web** | Next.js + React Flow + Monaco : mode visuel low-code, mode code, IA, autosave, Global Search | à venir |
| **5 — DevOps** | Azure DevOps intégré : pipelines ↔ solutions, promotion UAT/PRD contrôlée | à venir |
| **Horizon — MCP** | Le noyau exposé en serveur MCP : les agents IA opèrent la plateforme **à travers** les gates Operator | exploratoire |

---

## 9. Versions

| Version | Contenu |
|---|---|
| `2.4.1.8.2` | Baseline validée : matrice 18/18, round-trip sémantique, probe live avec restore exact, workspace/impact, snapshots, HOLD, politique d'artefacts. |
| `2.4.1.8.2+mac` (2026-11-28) | Scripts macOS natifs (`scripts/*.sh`, 19 fichiers) ; fixtures `examples/` recréées (47) ; cartographies (repo + solution pilote) ; plan produit Jupiter dans PROJET.md. |

Le versionnement suivra le schéma `majeure.mineur.corrective` avec baselines de régression obligatoires par version.

---

## 10. Documentation

| Document | Rôle |
|---|---|
| [PROJET.md](PROJET.md) | Source de vérité du chantier : vision, décisions, plan détaillé, zoom, audit daté |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Architecture cible : un cœur, trois clients ; IR versionnée ; UI recommandée |

---

> *Operator réussit si un ingénieur Power Platform passe moins de temps à naviguer entre des interfaces, et plus de temps à comprendre et changer la plateforme — en sécurité.*
