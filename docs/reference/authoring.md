# Guide d'authoring — créer et piloter un flow de A à Z

> **Doc maintenue à la main** (contrairement à [bricks.md](bricks.md) et [commands.md](commands.md), qui sont générés). Si une commande ou un brick change, ce guide est relu à la même occasion.
>
> Principe : on ne décrit **jamais** du JSON Power Automate à la main. On décrit un **IR** (Intermediate Representation), le compilateur produit le JSON, et les gates prouvent que le résultat est correct **avant** tout contact avec le live.

---

## 0. Les prérequis

1. **Authentification** — chaque commande live demande l'authentification Azure (décision D7 : zéro token sur disque côté CLI). La première exécution ouvre le navigateur ; le SSO fait le reste. Vérifiez votre identité à tout moment :
   ```bash
   npm run whoami
   ```
2. **La solution cible** — la plupart des commandes vivent dans une solution Dataverse :
   ```bash
   SOLUTION_ID=<guid> npm run solution:inspect
   ```

## 1. Les règles de nommage (obligatoires)

Un flow sans nom explicite devient illisible dans une solution de 46 flows. Règle :

- **Flow** : `[code solution] - [rôle]` — ex. `224590 - Send Demande to Validation`.
- **Connecteur (action)** : `[libellé du brick] - [rôle]` — ex. `Update Row - Update Population Data`.

Si l'utilisateur ne fournit pas de nom, le compilateur dérive ces noms du code solution et du rôle du flow. *(Règle implémentée sur `feature/authoring-naming`, en review.)*

## 2. Créer un flow neuf — le chemin complet

```
IR (JSON) → ir:validate → compile:build → compile:validate → flow:create → flow:verify
```

### Étape 1 — écrire l'IR

L'IR décrit des **nœuds** (briques) et des **arêtes** (ordre, contenance). Exemple minimal réel (extrait de `examples/compiler-hello.json`) :

```json
{
  "version": 1,
  "kind": "workflow",
  "metadata": { "sourceId": "224590-hello", "name": "224590 - Hello Operator" },
  "nodes": [
    { "id": "trigger", "brick": "core.manualTrigger", "label": "trigger", "config": {} },
    { "id": "parse_data", "brick": "core.parseJson", "label": "parse_data", "config": { "content": "{...}", "schema": { } } },
    { "id": "check_flag", "brick": "control.condition", "label": "check_flag", "config": { "expression": "@equals(body('parse_data')?['flag'], true)" } }
  ],
  "edges": [
    { "from": "trigger", "to": "parse_data", "kind": "control", "statuses": ["Succeeded"] },
    { "from": "parse_data", "to": "check_flag", "kind": "control", "statuses": ["Succeeded"] }
  ],
  "connections": { "shared_common_data_service": "agl_sharedcommondataserviceforapps_cdf1f" }
}
```

Points de vigilance :
- Les **arêtes `contains`** (avec `branch: "true"/"false"` pour une condition) portent les enfants d'un conteneur. Un enfant sans arête conteneur est rejeté.
- La liste des briques valides est générée dans [bricks.md](bricks.md) — jamais devinée.
- `connections` mappe chaque connecteur vers une **connection reference** existante (voir §4).

### Étape 2 — valider localement (aucun appel live)

```bash
FLOW_IR=examples/compiler-hello.json npm run ir:validate
FLOW_IR=examples/compiler-hello.json npm run compile:build
FLOW_IR=examples/compiler-hello.json npm run compile:validate
```

Le compilateur est **strict** : nœud orphelin, cycle de contenance, parent multiple, paramètre requis manquant, brick inconnue → erreur cataloguée en français avec une suggestion (catalogue D6, 56 codes).

### Étape 3 — créer le flow sur le live

```bash
FLOW_IR=examples/compiler-hello.json npm run flow:create
```

`flow:create` est un **WRITE** : il refuse sans confirmation et il refuse si une connection reference déclarée n'existe pas (`CONNECTION_REFERENCE_MISSING`, avec les refs utilisables dans `details`).

### Étape 4 — prouver

```bash
FLOW_ID=<guid du flow créé> npm run flow:inspect
FLOW_ID=<guid> FLOW_IR=examples/compiler-hello.json npm run flow:verify
```

`flow:verify` relit le flow live et compare au compilé : c'est la preuve, pas l'affirmation.

## 3. Modifier un flow existant — pull / plan / push / undo

```
flow:pull → modifier l'IR → flow:plan → flow:push → flow:verify → (si besoin) flow:push:undo
```

1. `npm run flow:pull` — rapatrie le flow live en IR local.
2. Modifier l'IR (ajouter un nœud, une arête…).
3. `npm run flow:plan` — **diff sans écriture** : montrez ce qui va changer AVANT de le faire.
4. `npm run flow:push` — pousse. Les connection references live existantes sont **préservées** (un push ne débranche jamais un flow).
5. `npm run flow:verify` — relit et compare.
6. `npm run flow:push:undo` — rollback si nécessaire (un snapshot de sécurité est créé avant chaque push).

## 4. Connection references

Lister ce qui existe dans l'environnement avant d'écrire `connections` :

```bash
npm run connection:list          # ex. 84 refs live
npm run connection-reference:resolve -- --connector shared_common_data_service
```

Puis dans l'IR : `"connections": { "<connectorLogicalName>": "<connectionReferenceLogicalName>" }`. Le nom logique est celui vu dans `connection:list` (ex. `agl_sharedcommondataserviceforapps_cdf1f`).

## 5. Ajouter un nouveau connecteur

Ne jamais coder un connecteur à la main : générer le squelette puis compléter :

```bash
npm run connector:inspect        # comment le connecteur est reconnu aujourd'hui
SCAFFOLD_FILE=<ir.json> npm run connector:scaffold
# → output/connector-scaffold/<brick>.md : les 4 blocs à coller + fixture matrice + manifeste
```

Le scaffold produit les blocs `OPERATION_HOSTS`, `NATIVE_OPENAPI`, `REQUIRED_PARAMETERS` et le manifeste — la même recette que les 23 briques réelles d'Odyssée (matrice 23/23).

## 6. Les gates — avant chaque commit

```bash
./scripts/regression-all.sh      # suites anti-régression complètes
npm run check && npm run lint && npm test
```

Toute brique nouvelle doit : entrer dans la matrice (+1 fixture), être couverte par une fixture `-invalid` (le négatif est obligatoire), et passer le sweep (toute fixture non déclarée = rouge).
