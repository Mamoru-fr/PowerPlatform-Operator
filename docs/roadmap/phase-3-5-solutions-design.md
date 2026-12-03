# Phase 3.5 — Gestion d'une solution dans son ensemble (design)

> Document de recherche & design — session du 2026-12-01, lecture seule sur le repo (aucune modification du code).
> Spécimen : solution pilote interne, explorée en **READ ONLY** via le registre réel (`runCommand`) et des requêtes metadata Dataverse. Les noms, identifiants et détails propres à l'environnement ne sont pas publiés.
> Objectif : permettre de valider le plan avec Alexis, puis découper en tranches sans re-exploration.

---

## 1. Enseignements de l'inventaire live

L'exploration d'une solution pilote a montré que l'inventaire doit inclure les composants personnalisés et standard. Les codes modernes se résolvent via `EntityDefinitions.ObjectTypeCode` et les codes historiques via l'optionset global `componenttype`. Le live reste la source de vérité lorsqu'un export est périmé.

### 1.4 Découvertes structurantes (validées live, à graver dans le design)

1. **Les codes de connection references peuvent différer** : le code historique 372 et l'`ObjectTypeCode` de `connectionreference` peuvent coexister selon l'environnement. Filtrer directement `connectionreferences` par `_solutionid_value` évite de dépendre d'un code.
2. **Les composants modernes peuvent utiliser l'`ObjectTypeCode` de leur entité comme `componenttype`.** La résolution utilise `EntityDefinitions` pour construire la map `ObjectTypeCode → LogicalName/EntitySetName`, en complément de l'optionset historique.
3. **Les entités d'intersect ne sont pas retrievables** : `appaction_appactionrule_classicrules`, `botcomponent_workflow` et `botcomponent_dvtablesearch` échouent en GET direct (`Retrieve does not support entities of type …`). Elles ne se listent que via `solutioncomponents`.
4. **Champs piégeux par entité** : `mcpserver` n'a pas `schemaname` (le nom est dans `name`) ; `sitemap` n'a pas de champ `name` ; `appsetting` n'a pas `appsettinguniqueid` ; `dvtablesearchentity.name` peut être null. Les selects par type doivent être testés.
5. **Types metadata = MetadataId, pas de row** : pour le type 1 (tables), `objectid` = `MetadataId` d'`EntityDefinitions` ; pour le type 9 (optionsets globaux), `objectid` = `MetadataId` de `GlobalOptionSetDefinitions`. La résolution de nom passe par la metadata, pas par un entityset classique.
6. **Les tables standard dans la solution** (systemuser, team, contact, sharepoint*) sont des composants à part entière de la solution — l'inventaire doit les afficher avec un marqueur `isCustomEntity` et non les filtrer silencieusement.

### 1.5 Repro (read-only)

```bash
npx tsx src/application/command-cli.ts run solution.list
# runCommand("solution.explore", { solutionId: "<solution-id>" })
# metadata : GlobalOptionSetDefinitions(Name='componenttype') ; EntityDefinitions?$select=LogicalName,EntitySetName,ObjectTypeCode,DisplayName
```

---

## 2. Cartographie API — comment Dataverse expose chaque type

### 2.1 La couche transport (déjà dans le repo)

- `dv(path)` — client OData v9.2 avec token D7 (`src/lib/dataverse/client.ts`).
- `allPages(path)` — pagination 5000/page (`src/lib/dataverse/paging.ts`).
- `guid()`, `literal()`, `buildFilter()`, `envFilters()` (WHERE_*) (`src/lib/dataverse/query.ts`).
- Pattern batch de résolution de noms : or-join par 20 (`chunks()` dans `src/lib/solution-explorer.ts`).

### 2.2 Les deux tables pivot

**`solutions`** — l'inventaire. Clés : `solutionid`, `uniquename`, `friendlyname`, `version`, `ismanaged`, `isvisible`, `_publisherid_value`, `installedon`, `modifiedon`, `description`, `rootcomponentsbehavior`. Requête type : `solutions?$select=solutionid,uniquename,friendlyname,ismanaged,version,modifiedon&$orderby=modifiedon desc`.

**`solutioncomponents`** — le contenu. Clés : `solutioncomponentid`, `_solutionid_value` (lookup), `objectid` (polymorphe : GUID du composant, ou MetadataId pour les types metadata), `componenttype` (code), `rootsolutioncomponentid` (parent pour les sous-composants), `rootcomponentbehavior`, `iscustomizable`, `ismetadata`. Requête type :
`solutioncomponents?$select=solutioncomponentid,objectid,componenttype&$filter=_solutionid_value eq {guid}` (+ `and componenttype eq N`, + `and rootsolutioncomponentid eq {guid}` pour les sous-composants d'une table).

Résolution des noms : or-join sur l'entityset du type (`<idField> eq {objectid} or …`), batches de 20 — pattern déjà prouvé dans `solution-explorer.ts` pour workflows/webresources, à généraliser.

### 2.3 Table par type — entityset, champs clés, requête

| Type (code) | Entité logique / entityset | Champs clés | Requête OData typique |
|---|---|---|---|
| Table (1) | metadata : `EntityDefinitions` | `MetadataId`, `LogicalName`, `SchemaName`, `DisplayName`, `OwnershipType`, `IsCustomEntity`, `EntitySetName`, `PrimaryIdAttribute` | `EntityDefinitions({metadataId})?$select=LogicalName,SchemaName` ; colonnes : `EntityDefinitions({id})/Attributes` ; relations : `/ManyToOneRelationships`, `/OneToManyRelationships` ; liste custom : `?$filter=IsCustomEntity eq true` |
| Colonne (2) | metadata : `EntityDefinitions(…)/Attributes` | `LogicalName`, `AttributeType`, `DisplayName`, `IsRequiredForForm` | via le parent table |
| Option Set global (9) | metadata : `GlobalOptionSetDefinitions` | `MetadataId`, `Name`, `OptionSetType`, `Options[].Value/Label` | `GlobalOptionSetDefinitions({id})` ; liste : `GlobalOptionSetDefinitions` |
| Saved Query/view (26) | `savedqueries` | `savedqueryid`, `name`, `returnedtypecode`, `querytype`, `fetchxml` | `savedqueries({id})?$select=savedqueryid,name,fetchxml` |
| Form (24/60) | `systemforms` | `formid`, `name`, `type`, `objecttypecode`, `formxml` | `systemforms({id})?$select=formid,name,formxml` |
| Workflow (29) | `workflows` | `workflowid`, `name`, `category` (5 = modern flow, 1-4 = classic), `statecode`/`statuscode`, `clientdata`, `_activeworkflowid_value`, `triggeroncreate`… | `workflows?$select=workflowid,name,category,statecode&$filter=workflowid eq …` (repo : `src/lib/flows/repository.ts`) |
| Web Resource (61) | `webresourceset` | `webresourceid`, `name`, `displayname`, `webresourcetype`, `content` (base64) | `webresourceset({id})?$select=webresourceid,name,webresourcetype` |
| Site Map (62) | `sitemaps` | `sitemapid`, `sitemapsxml` (**pas de champ name**) | `sitemaps({id})?$select=sitemapid` |
| Model-driven app (80) | `appmodules` | `appmoduleid`, `uniquename`, `name`, `clienttype`, `appmodulexmlmanaged` (peut être nul) | `appmodules({id})?$select=appmoduleid,name,uniquename` |
| Canvas App (300) | `canvasapps` | `canvasappid`, `name`, `_ownerid_value`, `status` (published?), `backreferenceid` | `canvasapps({id})?$select=canvasappid,name` |
| Connection Reference (372/10156) | `connectionreferences` | `connectionreferenceid`, `connectionreferencelogicalname`, `connectionreferencedisplayname`, `connectorid` (texte `/providers/Microsoft…`), `connectionid` | `connectionreferences?$select=…&$filter=_solutionid_value eq {guid}` (repo : `src/lib/connection-references/repository.ts`) |
| Environment Variable Definition (380) | `environmentvariabledefinitions` | `environmentvariabledefinitionid`, `schemaname`, `displayname`, `defaultvalue`, `type` (Json/Text/Number/…), `iscustomizable` | repo : `src/lib/environment-variables/repository.ts` |
| Environment Variable Value (381) | `environmentvariablevalues` | `environmentvariablevalueid`, `_environmentvariabledefinitionid_value`, `value` | idem (pattern : valeur la plus récente gagne) |
| Role (20) | `roles` | `roleid`, `name`, `_businessunitid_value` | `roles({id})?$select=roleid,name` |
| Field Security Profile (70) | `fieldsecurityprofiles` | `fieldsecurityprofileid`, `name` | `fieldsecurityprofiles({id})?$select=fieldsecurityprofileid,name` |
| App Action (10338) | `appactions` | `appactionid`, `name`, `_appmoduleid_value`, `ismodern` | `appactions({id})?$select=appactionid,name` |
| Bot / Copilot (10218) | `bots` | `botid`, `schemaname` (⚠ absent sur certaines rows : fallback `name`), `name` | `bots({id})?$select=botid,name` |
| Bot component (10219) | `botcomponents` | `botcomponentid`, `name`, `_botid_value` | `botcomponents({id})?$select=botcomponentid,name` |
| Power Pages site (10414) | `powerpagesites` | `powerpagesiteid`, `name` | `powerpagesites({id})?$select=powerpagesiteid,name` |
| Power Pages component (10413) | `powerpagecomponents` | `powerpagecomponentid`, `name`, `type` | `powerpagecomponents({id})?$select=powerpagecomponentid,name` |
| DV table search (10165) / entity (10167) | `dvtablesearchs` / `dvtablesearchentities` | `dvtablesearchid`, `name` / `dvtablesearchentityid` (name souvent null) | GET direct par id |
| App element (10094) / App setting (10097) | `appelements` / `appsettings` | `appelementid`, `_parentappmoduleid_value` / `appsettingid`, `_parentappmoduleid_value` | GET direct par id |
| MCP server (10292) | `mcpservers` | `mcpserverid`, `name` (**pas de schemaname**) | `mcpservers({id})?$select=mcpserverid,name` |
| Intersects (10341, 10225, 10228) | entityset présent mais **Retrieve non supporté** | — | liste uniquement via `solutioncomponents` |
| AI Project (401) | label optionset « AI Project » ; entityset `aiprojects` **absent du v9.2 de ce tenant** (404) | — | inventory-only pour l'instant |

### 2.4 Les API de gestion (pour les paliers 2-3)

| Opération | API Dataverse | Notes |
|---|---|---|
| Créer une solution | `POST solutions` (`uniquename`, `friendlyname`, `_publisherid_value`, `version`) | unmanaged |
| Ajouter un composant | action `AddSolutionComponent` (params `ComponentId`, `ComponentType`, `SolutionId`, `AddRequiredComponents`, `DoNotIncludeSubcomponents`) | unmanaged uniquement |
| Retirer un composant | action `RemoveSolutionComponent` (`ComponentId`, `ComponentType`, `SolutionId`) | retire du contenant, ne supprime pas l'objet |
| Publier | `PublishXml` (param `ParameterXml` ciblé) ou `PublishAllXml` | tout-environnement ; question « all hands » → voir §5 |
| Supprimer une solution | `DELETE solutions({id})` / action `DeleteSolution` | CRITICAL |
| Exporter | action `ExportSolution` (`SolutionName`, `Managed`, `TargetVersion`, `ExportAutoNumberingSettings`…) → base64 zip | lourd, binaire |
| Importer | action `ImportSolution` (`CustomizationFile` base64, `PublishWorkflows`, `OverwriteUnmanagedCustomizations`…) | async, logs dans `importjobs` |
| Clone/patch | `CloneAsSolution`, `CloneAsPatch` | patches deprecated par Microsoft |
| Lignes de table | `GET/POST/PATCH {entitySet}({id})`, `$select`, `$filter`, `@odata.etag` + `If-Match` | deleteRow reste bloqué (`CRITICAL_BRICK_DISABLED`, `src/lib/bricks/dataverse/compiler.ts:73`) |
| Schéma de table | `POST EntityDefinitions` (create), `POST EntityDefinitions({id})/Attributes` (colonne) | CreateEntity/CreateAttribute requests |
| Jobs d'import | table `importjobs` (`importjobid`, `progress`, `data` XML, `startedon`, `completedon`) | suivi async d'ImportSolution |
| Dépendances | `solutioncomponentdependency` table — nécessite solutioncomponentdefinition ; ou `missingdependencies.yml` côté pac | pour impact analysis croisé avec `workspace/impact.ts` |

Toutes ces actions sont appelables via le `dv()` existant (POST + body JSON). Rien à installer.

---

## 3. Veille externe — ce que les outils matures offrent

### 3.1 pac CLI (`pac solution …`) — la surface officielle de référence

`init, add-reference, list, delete, online-version, version, import, export, clone, publish, upgrade, add-license, check, create-settings, pack, unpack, add-solution-component, sync` (+ package deployer : `add-solution`, `add-external-package`).

Enseignements :
- Le cycle complet export → unpack → commit → pack → import → publish existe **depuis 10 ans** ; c'est le standard ALM. Les opérations qui ont du sens pour Operator : `list`, `export` (backup/transport), `import`, `publish`, `add-solution-component`, `delete` (à encadrer CRITICAL).
- **Nouveau format YAML de source control** (2025-2026) : `pac solution unpack` produit désormais `solution.yml`, `publisher.yml`, `solutioncomponents.yml`, `missingdependencies.yml` (YAML remplace `Customizations.xml`/`solution.xml` ; SolutionPackager XML devient legacy). Pour le palier 3 « source pack », viser le format YAML si on veut de la source diffable, ou s'appuyer sur le zip brut.
- `pac` fait tourner l'export/import via des services internes non documentés — une réimplémentation pure-API (actions `ExportSolution`/`ImportSolution`) est possible mais rend un zip, pas un dossier source ; l'unpack reste un job pour `pac` (subprocess) ou `SolutionPackager` (dotnet).

### 3.2 Serveurs MCP existants

| Serveur | Nature | Outils | Ce qu'Operator fait différemment |
|---|---|---|---|
| **Dataverse MCP Server** (Microsoft, GA + preview tools, `/api/mcp`) | officiel, activé par environnement | `list_tables`, `describe_table`, `read_query`, `fetch`, `search`, `create_record`, `update_record`, `delete_record`, `create_table`, `update_table`, `delete_table` | row/table CRUD natif, **zéro gestion de solution** (pas de solution.list, pas de composants, pas de publish). C'est exactement le blanc que la phase 3.5 remplit. Confirme aussi la demande : Microsoft juge le CRUD de rows via MCP légitime (avec gouvernance). |
| **Power Apps MCP Server** (Microsoft, public preview) | orienté maker/apps (agent feed, 3 outils app) | interaction app + records | pas notre axe (pas de cycle de vie de solution) |
| **hydr/dataverse-modelling-mcp** (GitHub) | communautaire, .NET, riche | workflows, flows, tables, views, security roles, solutions ; doc intégrée ribbon vs modern commands | le plus proche cousin. Fort sur le modeling metadata ; Operator garde son avantage : registre de commandes avec politique READ/WRITE/CRITICAL, snapshots/probe pattern, compilateur IR. |
| **michsob/powerplatform-mcp** (GitHub) | communautaire, MCP + CLI | query/config Dataverse + flow runs (runs, cancel, resubmit) via Flow API + Dataverse | montre l'intérêt des run history de flows — hors périmètre 3.5, à garder pour une phase flows runtime |

### 3.3 XrmToolBox

`_n.SolutionManager` (import async + logs XML en tree view), `MscrmTools.SolutionImport`, `Solution Export`… : l'outillage historique vit autour d'**import/export + vision des logs** (`importjobs`). Enseignement direct : toute commande d'import doit exposer le suivi `importjobs` (progress + erreurs de composant), pas juste un booléen.

### 3.4 Ce que la veille valide pour Operator

1. **Le CRUD de rows via MCP est légitime et attendu** (le serveur officiel le fait) — mais Operator y ajoute la confirmation à deux étages (confirmWrite + confirmCritical), que personne ne fait.
2. **Personne ne gère la solution comme un tout depuis un MCP** : listing per-type résolu en noms, add/remove component, publish encadré — c'est le positionnement de la phase 3.5.
3. **Le suivi async (importjobs) est la norme** chez les outils matures.
4. **Le YAML source format est la direction Microsoft** pour le source control des solutions.
5. **Ne pas réimplémenter pac** : export/import binaire oui (API), unpack/pack non (job pac/dotnet en subprocess — question §5).

---

## 4. Surface de commandes proposée (spec registre 3.5)

Conventions respectées : prefixes par domaine, pas de `catalogOnly` (tout immédiatement implémentable), effect READ/WRITE/CRITICAL, écritures de lignes = CRITICAL derrière `confirmWrite` + `confirmCritical` (policy `src/application/policy.ts` déjà en place), `dataverse.deleteRow` reste bloqué au compilateur. Toutes les commandes passent par `runCommand` (station master D9.2) et sont donc exposées au MCP via `operator_run`.

### Palier 1 — Lecture complète d'une solution et de chaque type (tout READ)

| Commande | Description | Entrée → sortie | Service |
|---|---|---|---|
| `solution.list` | Lister les solutions | – → {solutions, count} | **EXISTS** (`controllers/solutions.ts` → `resources.ts:listResource("solution")`) |
| `solution.inspect` | Détail d'une solution | {solutionId} → row solutions | **EXISTS** (`resources.ts:inspectSolution`) |
| `solution.explore` | Inventaire groupé par type + fichiers par type | {solutionId} → {dir, summary{counts}} | **EXTENSION** (`solution-explorer.ts` : intégrer la map `EntityDefinitions` ObjectTypeCode + résolution de noms générique par type) |
| `solution.context` | Contexte persistant d'une solution | {solutionId} → {dir, context} | **EXISTS** (`context.ts:saveSolutionContext`), bénéficie de l'extension explore |
| `solution.component.list` | Composants d'une solution, filtrables par type, résolus en noms | {solutionId, componentType?, nameContains?} → lignes {type, label, id, name, isCustom} | **EXTENSION/CRÉATION** — généralise `listResource("component")` (`resources.ts`) + la résolution chunks() de `solution-explorer.ts` dans un nouveau service `solution-components.ts` |
| `table.list` | Tables d'une solution (custom + standard marquées) | {solutionId} → [{logicalName, displayName, isCustom, ownership, metadataId}] | **CRÉATION** (service `tables.ts` : solutioncomponents type 1 → EntityDefinitions batch ; réutilise dv/allPages) |
| `table.inspect` | Schéma d'une table : colonnes, clés, relations, optionsets | {logicalName} → metadata résumée | **CRÉATION** (EntityDefinitions(id)/Attributes, ManyToOne/OneToMany, GlobalOptionSetDefinitions des Choice columns) |
| `app.list` | Apps d'une solution (model-driven + canvas) | {solutionId} → [{kind, id, name, uniquename}] | **CRÉATION** (appmodules 80 + canvasapps 300 via solutioncomponents) |
| `app.inspect` | Détail d'une app (appmodule : sitemap + appelements + appsettings ; canvas : name, status) | {appId, kind} → détails | **CRÉATION** (appmodules/appmodulexmlmanaged, appelements, appsettings, canvasapps) |
| `webresource.list` | Webresources d'une solution | {solutionId} → [{id, name, type}] | **EXISTS côté CLI** (`listResource("webresource")`), pas dans le registre → **CRÉATION** du contrôleur, service existant |
| `webresource.inspect` | Métadonnées + contenu (base64) d'une webresource | {webResourceId} → {meta, content} | **CRÉATION** (webresourceset ; contenu borné par maxChars output budget) |
| `view.list` | Vues (savedqueries) d'une solution | {solutionId} → [{id, name, target}] | **CRÉATION** (savedqueries via solutioncomponents type 26) |
| `optionset.list` | Optionsets globaux d'une solution + valeurs | {solutionId} → [{id, name, options[]}] | **CRÉATION** (GlobalOptionSetDefinitions via solutioncomponents type 9) |
| `role.list` | Rôles + field security profiles d'une solution | {solutionId} → [{kind, id, name}] | **CRÉATION** (roles 20 + fieldsecurityprofiles 70) |
| `connection-reference.list` | Références de connexion d'une solution | {solutionId?} → refs | **EXTENSION** (`connection-references/repository.ts` : corriger le filtre 372 → 10156/filtrer par `_solutionid_value` sur connectionreferences — bug live §1.4.1) |
| `environment-variable.list` | Variables d'env (définitions + valeurs) | {solutionId?} → defs+values | **EXTENSION** (scope optionnel solution via solutioncomponents 380 ; service `environment-variables/repository.ts` existant) |
| `flow.list` | Flows — scope solution optionnel | {solutionId?} → flows | **EXTENSION** (`flows/repository.ts:listFlows` + filtre solutioncomponents 29, pattern `workspace/indexer.ts:63`) |
| `bot.list` | Agent Copilot + composants d'une solution | {solutionId} → bot + components | **CRÉATION** (bots/botcomponents via solutioncomponents) |

**Palier 1 : 18 commandes — 3 EXISTS, 6 EXTENSIONS, 9 CRÉATIONS** (toutes READ, toutes immédiatement implémentables sur `dv`/`allPages` existants ; réutilisation du pattern chunks() de résolution de noms).

### Palier 2 — Gestion : composants, publication, lignes (WRITE/CRITICAL)

| Commande | Description | Effect | Entrée → sortie | Service |
|---|---|---|---|---|
| `solution.create` | Créer une solution unmanaged | WRITE | {uniquename, friendlyName, publisherId, version?} → {solutionId} | **CRÉATION** (POST solutions ; les publishers se lisent via `publishers`) |
| `solution.component.add` | Ajouter un composant existant à une solution unmanaged | WRITE | {solutionId, componentType, objectId, addRequiredComponents?} → {solutioncomponentid} | **CRÉATION** (action AddSolutionComponent via dv POST ; mirror pac `add-solution-component`) |
| `solution.component.remove` | Retirer un composant d'une solution unmanaged (l'objet reste) | WRITE | {solutionId, componentType, objectId} → ok | **CRÉATION** (action RemoveSolutionComponent) |
| `solution.component.publish` | Demander la publication d'un composant | WRITE | {kind, identifier, acknowledgeSharedUnmanagedLayer: true} → {requested, warning} | `PublishXml` : table, optionset global, dashboard ou webresource ; couches unmanaged partagées et effets associés aux tables. Aucune publication de solution entière ni `PublishAllXml`. |
| `table.row.list` | Lister les lignes d'une table (filtres $select/$filter contrôlés) | READ | {entitySet, select?, filter?, top?} → rows | **CRÉATION** (généralisation dv/allPages avec whitelist de sécurité ; réutilise query.ts) |
| `table.row.get` | Lire une ligne | READ | {entitySet, id, select?} → row | **CRÉATION** |
| `table.row.create` | Créer une ligne | **CRITICAL** | {entitySet, fields} → {id} | **CRÉATION** (confirmWrite + confirmCritical ; le serveur MCP officiel le fait sans double garde — Operator fait mieux) |
| `table.row.update` | Mettre à jour une ligne (ETag `If-Match` obligatoire) | **CRITICAL** | {entitySet, id, etag, fields} → ok | **CRÉATION** (pattern ETag déjà gravé dans flows/repository.updateClientData) |
| `table.row.delete` | Supprimer une ligne | **BLOQUÉ** | — | Conforme à la décision existante : deleteRow reste désactivé (`CRITICAL_BRICK_DISABLED`). Aucune commande exposée. |
| `table.create` | Créer une table (schéma) | **CRITICAL** | {logicalName, displayName, primaryName?, columns[]} → {metadataId} | **CRÉATION** (POST EntityDefinitions + Attributes) — lourd, à découper |
| `table.column.add` | Ajouter une colonne à une table | **CRITICAL** | {logicalName, column} → ok | **CRÉATION** (POST EntityDefinitions(id)/Attributes) |
| `environment-variable.value.set` | Mettre à jour conditionnellement une ligne texte existante | WRITE | {definitionId, valueId, etag, value} → {definitionId, valueId} | Pas de création ni d'upsert ; valeur effective non garantie. |
| `webresource.upload` | Créer une webresource sans la publier | WRITE | {webResourceId, solutionId, name, type, contentBase64, acknowledgeSharedUnmanagedLayer} → {webResourceId, published: false} | Création seulement ; couches unmanaged partagées. |
| `flow.*` (créer/muter/rollback) | Déjà couvert | WRITE | — | **EXISTS** (`flow.create` réel, flow.apply/rollback catalogOnly à implémenter au fil de l'eau — hors périmètre strict de 3.5) |
| `solution.delete` | Supprimer une solution unmanaged | **BLOQUÉ** | — | Trois vérifications et restauration locale pendant 30 jours restent à démontrer. |

**Palier 2 : ~13 commandes actives — 1 EXISTS, 12 CRÉATIONS** (les CRITICAL doublent la policy existante `confirmWrite` + `confirmCritical` ; deleteRow absent par design).

### Palier 3 — Export / import / source pack (CRITICAL, à trancher)

| Commande | Description | Effect | Service |
|---|---|---|---|
| `solution.export` | Exporter une solution en zip (unmanaged et/ou managed) → `output/exports/` | **CRITICAL** | **CRÉATION** (action ExportSolution → base64 → artifact-policy classification) |
| `solution.import` | Démarrer l'import asynchrone d'un ZIP validé | **CRITICAL** | `ImportSolutionAsync` ; acceptation distincte du résultat final |
| `solution.import.status` | Lire progression et dates d'un import, sans conclure sur son résultat | READ | `importjobs` ; les erreurs par composant ne sont pas exposées |
| `solution.unpack` / `solution.pack` | Dossier source (YAML nouveau format ou XML legacy) ↔ zip | CRITICAL | **CRÉATION conditionnelle** — requiert `pac` en subprocess (question §5.3) ; ne pas réimplémenter SolutionPackager |
| `solution.version` | Incrémenter la version (pattern `pac solution version`) | WRITE | **CRÉATION** (PATCH solutions version) — utile avant chaque export |

**Palier 3 : 4-6 commandes — CRÉATIONS**, fortement dépendant des arbitrages §5 (binaire vs source, subprocess pac ou non).

#### Export RECOVERY — état du 2026-12-03

L'export n'effectue aucune publication et exige les deux confirmations CRITICAL.
Le ZIP et ses métadonnées sont créés exclusivement en mode `0600`, sans écraser
un fichier existant ; ils restent sensibles et non chiffrés. Le validateur
`yauzl` vérifie les entrées et leur CRC avant l'écriture : ZIP32 STORE/DEFLATE,
128 MiB maximum par archive et par entrée, 512 MiB décompressés au total,
10 000 entrées et ratio 1 000:1. Les chemins dangereux, doublons, liens,
ZIP64 et archives chiffrées ou hors limites sont refusés.

Ces limites s'appliquent après réception de la réponse HTTP en mémoire ; elles
ne bornent ni le transport ni la durée totale. Un CRC ne prouve ni l'authenticité
ni la restauration. Un export unmanaged ne contient que les personnalisations
publiées. Le ZIP Dataverse de la solution synthétique a passé la validation et
`unzip -tqq` en live ; ses fichiers temporaires ont été supprimés.

#### Import — état du 2026-12-03

L'import exige les deux confirmations CRITICAL, un ZIP local validé et un GUID
de job fourni par l'utilisateur. Une requête acceptée ne signifie pas un import
réussi ; en cas de résultat incertain, examiner le job avant toute nouvelle
tentative. Des flows peuvent être activés et des personnalisations unmanaged
partagées écrasées malgré les options utilisées. La lecture de statut fournit
progression et dates sans interpréter le succès : Microsoft marque `importjob`
comme table à usage interne et les détails de composants ne sont pas exposés.
Un import PAC vide, vers une solution et un éditeur synthétiques nouveaux, a été
vérifié en live via le contrôleur, puis son statut via le registre. Une
webresource synthétique déjà présente a également été réimportée dans sa
solution après retrait de son association : celle-ci et le contenu ont été
vérifiés. Une installation séparée d'une nouvelle solution contenant une
nouvelle webresource synthétique a aussi réussi ; l'objet, son contenu et son
association ont été relus. Cela ne prouve pas l'import des autres types de
composants.

---

## 5. Les questions qui restent (à trancher par Alexis)

> **ARBITRAGES ALEXIS — 2026-12-01 (soir)** : Q6 → **correctif immédiat** (tranche dédiée, worktree séparé). Q5 → **tables standard affichées avec marqueur** `isCustom` (rien de silencieux). Q9 → **étendre les fichiers existants** (solution-explorer.ts / resources.ts), pas de nouveau dossier ; l'organisation du registre reste par domaine (solution.*, table.*… — presque tout vit dans une solution). Q8 → **arborescence portail dès le palier 1** (lecture site → pages, pas un listing brut). Les autres (Q1-Q4, Q7) restent ouvertes pour leurs paliers respectifs (2-3).

1. **Solutions managed** : les opérations de gestion (add/remove component, publish, delete) ne s'appliquent qu'aux unmanaged. Gère-t-on `ismanaged = true` en lecture seule + avertissement, ou refuse-t-on toute écriture ?
2. **Publication** : décision ultérieure d'Alexis : un composant uniquement via `PublishXml` ; pas de publication de solution entière ni de `PublishAllXml`. Les couches unmanaged sont partagées.
3. **Palier 3 binaire vs source** : export zip pur (API seule, pas de dépendance externe) ou dossier source (YAML) via subprocess `pac` ? Le repo est « no binary pushed hors pipeline » — un zip Dataverse dans `output/` est-il acceptable au titre d'artefact local (à classer DIAGNOSTIC/RECOVERY par artifact-policy) ?
4. **CRUD de lignes** : le serveur MCP officiel expose create/update/delete_record. Operator ne fait ni delete (décision gravée). Confirme-t-on create/update CRITICAL sans delete, même pour des tables de config ? (Les négatifs sont obligatoires : chaque commande CRITICAL doit prouver son refus sans confirmation.)
5. **Tables standard dans l'inventaire** (systemuser, contact, sharepoint*) : les afficher systématiquement avec marqueur, ou behind un flag `includeStandard` ?
6. **Correction du bug 372** (connection references invisibles via le filtre componenttype actuel) : correctif immédiat dans une tranche dédiée (impact : `connection-reference.list` + workspace index), ou fondu dans le palier 1 ?
7. **Flows classic (category 1-4)** : les commandes flow.* doivent-elles filtrer cat 5 partout (statu quo repo) ?
8. **Scope bot / Power Pages** : un listing brut par pages suffit-il, ou faut-il une vraie lecture « portail » (arborescence site → pages) en palier 1+ ?
9. **Où vit le code** : nouveau dossier `src/lib/solutions/` (components, publish, export/import) + contrôleurs `src/application/controllers/` ; ou étendre `solution-explorer.ts`/`resources.ts` existants ? Ma recommandation : nouveau `src/lib/solutions/`, les fichiers existants restent en place (diff minimal), la carte est mise à jour.

---

## 6. Découpage suggéré en tranches (une brique vérifiable par session)

1. **T1 — La map des types** : extension de `solution-explorer.ts` (optionset et EntityDefinitions ObjectTypeCode, cache par exécution) + extension `solution.explore`. Gate : types et comptes conformes à l'inventaire live.
2. **T2 — Le bug 372** : ✅ **décidé correctif immédiat** — tranche dédiée (filtre `_solutionid_value` direct sur connectionreferences) + test négatif du filtre historique.
3. **T3 — Palier 1 lecture** : `solution.component.list` + `table.list`/`table.inspect` (la plus grosse valeur). Gates : tables custom et standard et colonnes conformes au schéma live.
4. **T4 — Palier 1 suite** : app/webresource/view/optionset/role/bot.list (même mécanique, dictionnaire de selects testé — §1.4.4) + **lecture arborescente Power Pages** (décision Alexis : site → pages dès le palier 1, pas un listing brut).
5. **T5 — Palier 2 encadré** : solution.create/component.add/remove (WRITE, unmanaged only) ; component.publish cible un composant sans garantir l'isolement d'une solution. Négatifs : managed refusé pour add/remove, confirmation WRITE requise.
6. **T6 — CRITICAL lignes** : table.row.create/update avec double confirmation + ETag ; preuves de rejet.
7. **T7+ — Palier 3** : après arbitrage Q3.

---

## 7. Sources

- Live Dataverse v9.2 : `solutions`, `solutioncomponents`, `GlobalOptionSetDefinitions(Name='componenttype')`, `EntityDefinitions`, entitysets par type — requêtes read-only du 2026-12-01.
- Repo : `.vibe/plans/code-map.md` (baseline 2.4.1.8.2), code cité in-line (`src/lib/…`, `src/application/…`).
- Microsoft Learn : solutioncomponent entity reference ; solution API (ImportSolution, ExportSolution, CloneAsSolution, CloneAsPatch) ; PublishXml/PublishAllXml actions ; AddSolutionComponent/RemoveSolutionComponent requests ; Dataverse MCP Server reference (GA + preview tools) ; Power Apps MCP Server (preview) ; Solution YAML source control format ; pac solution commands.
- GitHub : `hydr/dataverse-modelling-mcp`, `michsob/powerplatform-mcp`.
- XrmToolBox : `_n.SolutionManager`, `MscrmTools.SolutionImport`.
