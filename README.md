# PowerPlatform Operator

> **Le control plane unifié de la Power Platform.** Un noyau robuste, des services qui s'y branchent, une seule interface pour les développeurs comme pour les non-développeurs.

**Version actuelle :** `2.4.1.8.2` — *noyau compilateur validé, fondation opérationnelle éprouvée, mutation live contrôlée démontrée.*
**Statut :** socle dur en production de développement — le produit graphique multi-services se construit par-dessus.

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
       │           │
       │           └── FetchXML Builder (service externe branché ici)
       └── Azure DevOps (service proche du noyau : ALM, pipelines)
```

**Règles d'orbite** : une lune ne parle qu'au noyau et à l'API Microsoft de son domaine ; le noyau ne connaît pas les lunes ; l'interface consomme le registre de commandes du noyau. L'implémentation actuelle est un **monolithe modulaire** (un seul déployable, frontières strictes) — un module peut être détaché en service séparé sans réécriture.

Détail complet : [ARCHITECTURE.md](ARCHITECTURE.md) · Décisions et plan : [PROJET.md](PROJET.md) · Carte du code : [.vibe/plans/code-map.md](.vibe/plans/code-map.md)

---

## 3. Ce qui est validé aujourd'hui

Le noyau est **prouvé contre du réel**, pas seulement contre des fixtures :

| Domaine | Résultat |
|---|---|
| Compilation TypeScript (`tsc --noEmit`) | ✅ PASS |
| **Matrice compilateur** (validate · build · shape · dependencies · roundtrip · negative) | ✅ **18 / 18 PASS** |
| Round-trip sémantique IR ↔ Power Automate | ✅ PASS (equivalence vérifiée) |
| Import IR de **46 flows réels** de la solution Odyssée | ✅ **46 / 46, zéro erreur** |
| Flow de référence (Update Demand Status) | ✅ baseline exacte : 62 nœuds, 144 arêtes, 0 opaque |
| Mutation live contrôlée (probe `integration.add`) | ✅ écriture Microsoft + read-back + **restore exact vérifié** (hash avant/après identiques) |
| Garde HOLD (gèle d'un flow live, restore vérifié) | ✅ PASS |
| Politique de sécurité des artefacts (DIAGNOSTIC redacted / RECOVERY exact) | ✅ PASS |
| Résolution de ressources AUTO / INTERACTIVE / EXPLICIT | ✅ PASS |
| Indexation workspace + graphe d'impact | ✅ PASS (46 flows, 111 nœuds, 432 arêtes détaillées) |
| Suites de régression locales (macOS et Windows) | ✅ PASS |

Le compilateur couvre actuellement **~85 % des types d'actions réellement utilisés** dans la solution pilote Odyssée (voir [docs/cartographie-odyssee.md](docs/cartographie-odyssee.md)). Les briques manquantes (`Response`, child flow, `Recurrence`, `BusinessEvent`) sont planifiées en priorité — voir la feuille de route.

### Limites assumées

- Le produit reste aujourd'hui un **CLI / noyau d'ingénierie** : l'interface graphique unifiée n'est pas encore construite.
- La couverture live Microsoft est partielle : certains cas de la matrice sont `LOCAL_ONLY` et attendent des preuves live supplémentaires.
- Le workspace de régression repose sur l'environnement de développement réel : les compteurs sont des **baselines d'environnement**, pas des limites du produit.

---

## 4. Prérequis et dépendances

| Prérequis | Détail |
|---|---|
| **Node.js** | ≥ 20 (validé sur v22) — `tsx` exécute le TypeScript directement |
| **npm** ou **pnpm** | `pnpm-lock.yaml` fourni ; `npm install` fonctionne aussi |
| **Compte Azure** | accès à un environnement Dataverse (l'auth passe par Azure Identity) |
| **macOS** | scripts Bash natifs (`scripts/*.sh`, compatibles bash 3.2) |
| **Windows** | scripts PowerShell (`scripts/*.ps1`) |

**Dépendances npm** (voir `package.json`) : `@azure/identity` (authentification Microsoft), `typescript`, `tsx`, `@types/node` — volontairement minimalistes : le noyau n'a aucune dépendance lourde.

**Variables d'environnement principales** : `DATAVERSE_URL` (URL de l'environnement, défaut : dev FR037), `FLOW_ID`, `SOLUTION_ID`, `IR_FILE`, `CONFIRM_WRITE=YES` (obligatoire pour toute écriture live). Table complet : [code-map §3](.vibe/plans/code-map.md).

---

## 5. Démarrage rapide

```bash
# 1. Installer
npm install

# 2. Vérifier que le noyau compile
npm run check

# 3. Lancer toute la suite de régression locale (macOS)
./scripts/regression-all.sh        # → « ALL 2.4.1.8.2 REGRESSION SUITES PASSED »

# 4. Inspecter un flow réel (auth Azure à chaque exécution)
FLOW_ID=<id-du-flow> npm run flow:inspect
FLOW_ID=<id-du-flow> npm run flow:graph

# 5. Compiler un IR local
IR_FILE=examples/compiler-hello.json npm run compile:validate
IR_FILE=examples/compiler-hello.json npm run compile:build      # → output/compiler/definition.json
IR_FILE=examples/compiler-hello.json npm run compile:roundtrip  # → equivalent: true
```

---

## 6. Ce que Operator sait faire

### Flux (Power Automate)
Lister, inspecter, construire le graphe, planifier une mutation locale, appliquer **sous confirmation**, annuler (rollback), snapshots, dérivations de diagnostic, diffs sémantiques et bruts, restauration avec safety-snapshot.

### IR — Représentation intermédiaire
Chaque flow est importé dans une IR en graphe (nœuds, arêtes de contrôle / conteneur / données) plutôt que manipulé comme du JSON brut. C'est le pivot de tout : validation, analyse de dépendances, compilation, round-trip, comparaison d'environnements, IA.

### Compilateur IR → Power Automate
Contrôle : Condition, Scope, Foreach, Switch, Until, Terminate. Données : Parse JSON, Initialize/Set/Increment Variable, Append String/Array, Select, Filter Array. Dataverse : row-changed trigger, Get/List/Create/Update Row (**deleteRow volontairement bloqué**). Connecteurs natifs : SharePoint (7 opérations), Office 365 Users (2), Teams (1) — chacun avec gates validate/build/shape/dependencies/roundtrip/negative.

### Sécurité et sûreté (le cœur de la philosophie)
- **READ vs WRITE** : chaque commande est cataloguée avec son effet ; les écritures exigent `CONFIRM_WRITE=YES` + snapshot.
- **Pattern probe** : inspecter → planifier → valider → snapshotner → écrire → relire (read-back) → vérifier → restaurer exactement.
- **Authentification à chaque exécution** : aucune credential persistante côté CLI ; l'interface sera l'unique broker de session (décision D7 de PROJET.md).
- **Artefacts classés** : DIAGNOSTIC (redacted avant persistance) vs RECOVERY (exact, marqué sensible) — jamais de secret brut dans un diagnostic.

### Workspace et impact
Index multi-solutions, graphe de relations (READS / USES / CALLS / WRITES / TRIGGERS_ON / DELETES), impact inverse (« qui dépend de cette colonne ? »), comparaison d'environnements à venir.

---

## 7. Qualité — les gates

Aucune évolution du noyau ne passe sans :

```text
npm run check               # TypeScript
./scripts/matrix-regression.sh    # matrice compilateur : 18/18 exigés
./scripts/regression-all.sh       # toutes les suites locales
```

Un gate `MISSING` est un échec ; `NOT_APPLICABLE` est réservé aux cas qui ne s'appliquent vraiment pas. Les négatifs sont obligatoires : chaque brique doit prouver qu'elle **rejette** correctement les entrées invalides (branches manquantes, expressions absentes, collisions de noms, paramètres requis…).

---

## 8. Feuille de route

Détail exécutable (tâches, fichiers, gates) : [PROJET.md §4–§6](PROJET.md).

| Phase | Contenu | Statut |
|---|---|---|
| **0 — Socle** | Service d'identité à deux modes (auth à chaque exécution, injection UI) ; catalogue d'erreurs lisibles | ▶ en cours |
| **1 — Power Automate 100 %** | Briques `Response`, child flow, `Recurrence`, `BusinessEvent` ; régression « Odyssée réel » | à venir — priorité |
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
| `2.4.1.8.2+mac` (2026-11-28) | Scripts macOS natifs (`scripts/*.sh`, 19 fichiers) ; fixtures `examples/` recréées (47) — toutes suites vertes en local ; cartographies (repo + solution pilote Odyssée) ; plan produit Jupiter dans PROJET.md. |

Le versionnement suivra le schéma `majeure.mineur.corrective` avec baselines de régression obligatoires par version.

---

## 10. Documentation

| Document | Rôle |
|---|---|
| [PROJET.md](PROJET.md) | Source de vérité du chantier : vision, décisions, plan détaillé, zoom, audit daté |
| [.vibe/plans/code-map.md](.vibe/plans/code-map.md) | Carte du code : chaque commande → fichier → utilité, recettes d'extension |
| [docs/cartographie-odyssee.md](docs/cartographie-odyssee.md) | Cartographie de la solution pilote Odyssée (composants, flows, connecteurs, couverture) |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Architecture cible : un cœur, trois clients ; IR versionnée ; UI recommandée |

---

> *Operator réussit si un ingénieur Power Platform passe moins de temps à naviguer entre des interfaces, et plus de temps à comprendre et changer la plateforme — en sécurité.*
