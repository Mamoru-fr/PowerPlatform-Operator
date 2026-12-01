# M1 — Cartographie des dépendances & plan de découpage

*Généré le 2026-11-29 par analyse statique des imports de `src/**/*.ts` (86 arêtes brutes, 0 non résolu, externes : `node:*`, `@azure/identity`, `vitest` uniquement).*
*Périmètre « prod » : suites de régression (`*-regression.ts`, `tests/`) exclues de l'analyse des cycles.*

## 1. Ce qui est déjà sain

- **Zéro dépendance externe inattendue** : `node:`, `@azure/identity`, `vitest` (tests). Pas de framework caché.
- **`core` est presque pur** : 25 compiler→core, 7 flows→core, 5 snapshots, 4 connection-references… tout le monde s'appuie sur `core`, et `core` ne dépend de personne en runtime (ses 3 imports sortants viennent des suites de régression, exclues en prod).
- **`auth`** : 1 seul dépassement (vers `(racine)`).

## 2. Le hub central à démanteler : `src/` racine

Les fichiers à la racine de `src/` (`config.ts`, `context.ts`, `resources.ts`, `solution-explorer.ts`, `output.ts`, `registry.ts`…) sont le point de fuite structurel :

- **9 modules tirent vers la racine** (compiler×9, cli×5, workspace×3, connection-references×3, donors×2…)
- La racine tire vers **dataverse (×6)** et **flows (×2)**
- `context.ts` → `flows/repository.ts` + `flows/graph.ts` : le contexte global tire le métier
- `config.ts` est importé par tous les CLI/probes (outputDir) — cycle `(racine) → flows → compiler → (racine)`

## 3. Cycles — classés

### 3.1 Cycles fictifs (types seulement — inoffensifs, à verrouiller par lint)
- `bricks → ir` : `import type { IRNode }` — **déjà** en `import type`, effacé au runtime. Cycle `ir ↔ bricks` = types only. ✔ à préserver en l'état.
- `ir ↔ expressions` : à vérifier, probablement idem.

### 3.2 Vrais cycles runtime (à casser, par ordre de valeur)

| # | Cycle | Cause racine | Casse proposée |
|---|---|---|---|
| C1 | `dataverse → application → …→ dataverse` | `dataverse/client.ts` importe `getApplicationContext()` (il va chercher son credential) | **Injection** : `dv()` reçoit le credential par paramètre (couture D7 déjà en place) — le client n'importe plus application |
| C2 | `(racine) → flows → compiler → (racine)` | `config.ts` + `output.ts` à la racine, tirés par tous les probes/CLI | **Déplacer `config.ts` + `output.ts` dans `core/`** (les 11 importateurs suivent) |
| C3 | `flows → compiler` (code-first → build/roundtrip) + `compiler → flows` (probes → repository) | deux familles de probes vivent dans `compiler/` mais appartiennent aux services live | **Déplacer `probe*.ts`, `hold*.ts`, `integration/*` vers `operations/` ou `services/probes/`** — le compilateur redevient pur (build/validate/roundtrip) |
| C4 | `ir ↔ flows` (importer → graph/source-index ; code-first → importer) | l'importeur IR utilise le grapheur de flows | **Déplacer `graph.ts` + `source-index.ts` vers `ir/`** (ce sont des utilitaires d'analyse du clientdata, pas du domaine flows) |
| C5 | `connectors → bricks → connectors` | `connectors/context.ts` importe `importConnectorConfig` de bricks | **`importConnectorConfig` descend dans `connectors/`** (ou dans core de la reconnaissance) |
| C6 | `(racine) → flows` (`context.ts`) | le contexte global tire le métier | fusion dans `application/context.ts` (la couture D7 existe déjà) |

## 4. Architecture cible (D1 — Jupiter)

```text
core/        (zéro dépendance sortante)
  config, output, errors, fields, identifiers, hash, json, environment,
  ir/model, safety
adapters/    (parlent à Microsoft ; dépendent de core uniquement)
  dataverse, power-automate, connections, connectors,
  connection-references, environment-variables
services/    (le métier ; core + adapters)
  compiler (pur : validate/build/roundtrip)
  ir/importer, bricks, flows (repo + code-first), workspace,
  snapshots, donors, operations, security, resolution, application
apps/        (points d'entrée)
  cli, (racine restante: resources, solution-explorer)
tests/       (vitest unit + suites de régression)
```

Règle de traverse : `apps → services → adapters → core`, jamais l'inverse ni de skip (règle AGENTS §2).

## 5. Plan M2 (extraction) — ordre proposé

Chaque étape = une branche, filet vert avant/après (les 27 suites + 34 tests vitest + gates CI) :

1. **M2-a (C1)** — injection du credential dans `dataverse/client.ts`. Impact : 1 fichier + ses appelants. Valeur : casse le plus gros cycle, prépare l'UI-broker.
2. **M2-b (C2)** — `config.ts` + `output.ts` → `core/`. Impact : ~12 imports mécaniques.
3. **M2-c (C4)** — `graph.ts` + `source-index.ts` → `ir/`. Impact : 3 importeurs.
4. **M2-d (C3)** — probes/hold/integration → `operations/` (ou `services/probes/`). Impact moyen ; le compilateur redevient pur.
5. **M2-e (C5+C6)** : finition (connectors/context, context.ts racine).

Après chaque étape : re-générer cette cartographie et prouver la baisse des cycles (objectif : 0 cycle runtime en fin de M2).

## 6. Directive Alexis intégrée

Toute fonction exportée déclare son type de retour explicite (interface/type) — appliqué à tout nouveau code M2+ (testabilité, prévisibilité des retours de flows/fonctions, habitude AMD Express).

## 7. Validation requise (Alexis)

- [ ] Valider l'architecture cible (§4) — c'est le contrat des couches pour tout M2+
- [ Valider l'ordre M2 (§5) ou le réordonner
- [ ] Trancher : `output/` reste gitignored (oui aujourd'hui) ; `docs/`/ce rapport — commit ou local ?
