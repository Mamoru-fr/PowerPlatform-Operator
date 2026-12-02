# Phase 3.5 — Gestion d'une solution dans son ensemble (design)

> Document de recherche & design — session du 2026-12-01, lecture seule sur le repo (aucune modification du code).
> Spécimen : solution **Odyssée** (tenant dev `[TENANT-DEV — voir le doc local]`), explorée en **READ ONLY** via le registre réel (`runCommand`) et des requêtes metadata Dataverse.
> Objectif : permettre de valider le plan avec Alexis, puis découper en tranches sans re-exploration.

---

## 1. Inventaire réel — la solution Odyssée vue du live

### 1.1 Identification

| Propriété | Valeur |
|---|---|
| `uniquename` | `Odyssee` |
| `friendlyname` | `Odyssée` |
| `solutionid` | `c648c73b-fa1d-f111-8341-6045bdde7f5d` |
| `ismanaged` | `false` (unmanaged) |
| `version` | `2.0.261112.2` |
| `modifiedon` | `2026-11-12T08:07:12Z` |
| organisation | `[ORG-ID — voir le doc local]` |

L'environnement contient **465 solutions**. Une seule autre solution `agl*` : `agl_GlobalCockpitmigrated` (`147bf684-d4a8-4db2-8476-713efceed934`, unmanaged, 1.0). Le préfixe `agl` du publisher est confirmé, mais l'`uniquename` de la solution cible est `Odyssee` (pas `agl_OdysseeBackOffice` — c'est le nom de l'app model-driven).

### 1.2 Les 818 composants, par `componenttype` (live, 2026-12-01)

`solution.explore` renvoie 818 lignes `solutioncomponents` réparties en **27 codes distincts**. Complément : les codes ≥ 10000 ont été résolus via `EntityDefinitions` (`ObjectTypeCode`), les codes historiques via l'optionset global `componenttype` (90 valeurs).

| Code | Type (label tenant / entité logique) | Count | Exemple concret (nom, id) |
|---:|---|---:|---|
| 10413 | powerpagecomponent — Site Component (portail Power Pages) | 299 | `PdfJsLib` — `7f8a9b0c-1d2e-4f3a-8b4c-5d6e7f8a9b0c` |
| 10338 | appaction — App Action (commandes modernes) | 267 | `Rejeter!08c621ac0e8147fab45ad92729d75774` — `4d2af33c-e4eb-48f5-9193-197f8e4d4218` |
| 10341 | appaction_appactionrule_classicrules (intersect) | 76 | non retrievable (voir §1.4) |
| 29 | Workflow (cloud flows modernes) | 46 | `Odyssée Workflow - Apply Modification on Files from a Demande` — `6398b085-c747-f111-bec6-0022489a401e` |
| 1 | Entity/Table | 22 | `agl_demande` — `35442013-7f1d-f111-8341-000d3adb849c` |
| 10219 | botcomponent — Agent component (Copilot Studio) | 20 | `Validation Configuration, Site, Document Rule…` — `c6ded950-5c23-4aa7-8df0-426200f79d90` |
| 10167 | dvtablesearchentity (recherche Dataverse) | 19 | name null — `d3a0e9f1-dc63-f111-a825-000d3ab7e38b` |
| 9 | Option Set global | 11 | `GlobalOptionSetDefinitions(2f382e85-2b28-f111-8342-000d3a657021)` |
| 380 | Environment Variable Definition | 11 | `Upload And Tag Document To SharePoint` — `b2f4b00d-326a-f111-a826-000d3a6571d5` |
| 61 | Web Resource | 9 | `cr5ab_odyssee-setdocumentdatafieldsinreadonlyorn…` — `cf324aac-6d39-f111-88b4-000d3ab0d35f` |
| 10156 | connectionreference | 7 | logicalname + connectorid `/providers/Microsoft…` — `b1e44f68-fc1d-f111-8342-000d3ab4b4f6` |
| 70 | Field Security Profile | 6 | `FSP - ALL - Admin` — `2067df03-3e37-f111-88b5-000d3a6571d5` |
| 20 | Role | 4 | `Admin` — `6556134d-b622-f111-8342-0022489a401e` |
| 10165 | dvtablesearch | 3 | `M365_Primary_model_agl_OdysseeBackOffice` — `d2a0e9f1-dc63-f111-a825-000d3ab7e38b` |
| 10225 | botcomponent_workflow (intersect) | 3 | non retrievable |
| 10094 | appelement — MDA element | 2 | parent appmodule `937fbd48…` — `ae063c5a-8832-f111-88b5-000d3a6571d5` |
| 10097 | appsetting — MDA setting | 2 | `ac0ab3b9-ef49-f111-bec6-7c1e52fc9b2f` |
| 10228 | botcomponent_dvtablesearch (intersect) | 2 | non retrievable |
| 300 | Canvas App | 1 | `agl_odysseebackofficedefaultcommandlibrary_4ecca` — `d7cdb962-bb14-4a08-92e7-d9f7b080496f` |
| 10292 | mcpserver | 1 | `agl_OdysseeBackOffice_MCPServer` — `8b5c66c5-ef49-f111-bec7-000d3a6571d5` |
| 62 | Site Map | 1 | `637fbd48-6c27-f111-8342-0022489a401e` |
| 80 | AppModule (app model-driven) | 1 | `agl_OdysseeBackOffice` — `937fbd48-6c27-f111-8342-0022489a401e` |
| 10415 | powerpagesitelanguage | 1 | `English` — `30328399-b9fc-43b8-b224-a0cdbefbb4bb` |
| 10414 | powerpagesite | 1 | `Odyssée` — `296ed708-cb43-4cc7-95ec-8e83e7cf04a0` |
| 10218 | bot — Agent Copilot Studio | 1 | `agl_Odysse` (« Odyssée ») — `1efa84ed-96d3-f111-a05a-70a8a57d1304` |
| 26 | Saved Query (view) | 1 | `Teams Lookup View` — `57e39843-404c-48e5-b1d9-1889098fb65c` |
| 401 | AI Project (label optionset) | 1 | `385da21b-6c83-4eee-9079-9d26b74a6ffd` |

**Total : 818 composants, 27 types.**

### 1.3 Détail des types significatifs

**Tables (type 1, 22)** — 15 tables métier `agl_*` + 7 tables standard référencées :
`agl_demande`, `agl_projectcode`, `agl_projectcodeaction`, `agl_projectcodedemande`, `agl_population`, `agl_site`, `agl_country`, `agl_departement`, `agl_action`, `agl_documentslist`, `agl_documentrule`, `agl_validation`, `agl_validationconfiguration`, `agl_auditlog`, `agl_teamsviewer` ; plus `systemuser`, `team`, `contact`, `sharepointdocumentlocation`, `sharepointdocument`, `sharepointmanagedidentity`, `sharepointsite`.
→ Le paramétrage SharePoint (sites, emplacements, managed identity) est **dans la solution** : une commande « tables de la solution » doit distinguer custom vs standard.

**Flows (type 29, 46)** — tous `category = 5` (modern flows). 45 activés (`statecode 1`), 1 désactivé : `Odyssée Workflow - Communication V1` (`be498e7b-e640-7cac-6ff1-0154d1e04f7d`). Le flow de test officiel `Odyssée - Send Demande to Validation` (`a96ba763-2cf7-7e31-cb44-026a8a01cb1e`) est bien présent. Trois familles de nommage : `Odyssée Workflow - …`, `Odyssée - …`, `Odyssee -- Power Pages - …` (flux du portail).

**Divergences export ↔ live** (le repo possède un export pac de la solution, cf. `docs/cartographie-odyssee.md`) : l'export dit 21 entities (live : 22), 22 webresources (live : 9), 3 canvas apps (live : 1). **Confirmation du principe déjà gravé : le live est la source de vérité, l'export périmé.**

### 1.4 Découvertes structurantes (validées live, à graver dans le design)

1. **`componenttype` des connection references = 10156 dans ce tenant, pas 372.** La requête `solutioncomponents?$filter=…componenttype eq 372` renvoie **0 ligne** pour Odyssée ; les 7 références portent `10156` (= `ObjectTypeCode` de l'entité `connectionreference`). Or `src/lib/connection-references/repository.ts:47` filtre sur `componenttype eq 372` → **le service existant ne voit pas les connection references d'Odyssée**. À corriger (EXTENSION) : filtrer sur 10156, ou mieux, filtrer directement `connectionreferences` par `_solutionid_value` (le pattern 372 reste celui de la doc Microsoft ; les deux codes coexistent selon les tenants/versions).
2. **Les composants modernes (codes ≥ 10000) portent comme `componenttype` l'`ObjectTypeCode` de leur propre entité.** L'optionset global `componenttype` (90 valeurs, historiques) ne les couvre pas. La résolution fiable est : `EntityDefinitions` → map `ObjectTypeCode → LogicalName/EntitySetName`. C'est le mécanisme à intégrer dans `src/lib/registry.ts` (aujourd'hui 17 types statiques, et 715/818 composants Odyssée tombent en `unknown`).
3. **Les entités d'intersect ne sont pas retrievables** : `appaction_appactionrule_classicrules` (76), `botcomponent_workflow` (3), `botcomponent_dvtablesearch` (2) échouent en GET direct (`Retrieve does not support entities of type …`). Elles ne se listent que via `solutioncomponents`. Le design ne doit pas promettre d'inspect par id pour ces types.
4. **Champs piégeux par entité** (validés par erreurs 400 live) : `mcpserver` n'a pas `schemaname` (le nom est dans `name` — l'export doc dit pourtant `agl_OdysseeBackOffice_MCPServer`) ; `sitemap` n'a pas de champ `name` ; `appsetting` n'a pas `appsettinguniqueid` ; `dvtablesearchentity.name` est null. Les selects par type doivent être un dictionnaire testé, pas une convention devinée.
5. **Types metadata = MetadataId, pas de row** : pour le type 1 (tables), `objectid` = `MetadataId` d'`EntityDefinitions` ; pour le type 9 (optionsets globaux), `objectid` = `MetadataId` de `GlobalOptionSetDefinitions`. La résolution de nom passe par la metadata, pas par un entityset classique.
6. **Les tables standard dans la solution** (systemuser, team, contact, sharepoint*) sont des composants à part entière de la solution — l'inventaire doit les afficher avec un marqueur `isCustomEntity` et non les filtrer silencieusement.

### 1.5 Repro (read-only)

```bash
npx tsx src/application/command-cli.ts run solution.list           # → Odyssee c648c73b-fa1d-f111-8341-6045bdde7f5d
# script jetable /tmp : runCommand("solution.explore", { solutionId: "c648c73b-…" })  → output/executions/<stamp>_solution-explore_…/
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
| Model-driven app (80) | `appmodules` | `appmoduleid`, `uniquename`, `name`, `clienttype`, `appmodulexml` | `appmodules({id})?$select=appmoduleid,name,uniquename` |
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
| `solution.explore` | Inventaire groupé par type + fichiers par type | {solutionId} → {dir, summary{counts}} | **EXTENSION** (`solution-explorer.ts` : 715/818 composants sont `unknown` — intégrer la map `EntityDefinitions` ObjectTypeCode + résolution de noms générique per-type ; c'est le cœur du palier) |
| `solution.context` | Contexte persistant d'une solution | {solutionId} → {dir, context} | **EXISTS** (`context.ts:saveSolutionContext`), bénéficie de l'extension explore |
| `solution.component.list` | Composants d'une solution, filtrables par type, résolus en noms | {solutionId, componentType?, nameContains?} → lignes {type, label, id, name, isCustom} | **EXTENSION/CRÉATION** — généralise `listResource("component")` (`resources.ts`) + la résolution chunks() de `solution-explorer.ts` dans un nouveau service `solution-components.ts` |
| `table.list` | Tables d'une solution (custom + standard marquées) | {solutionId} → [{logicalName, displayName, isCustom, ownership, metadataId}] | **CRÉATION** (service `tables.ts` : solutioncomponents type 1 → EntityDefinitions batch ; réutilise dv/allPages) |
| `table.inspect` | Schéma d'une table : colonnes, clés, relations, optionsets | {logicalName} → metadata résumée | **CRÉATION** (EntityDefinitions(id)/Attributes, ManyToOne/OneToMany, GlobalOptionSetDefinitions des Choice columns) |
| `app.list` | Apps d'une solution (model-driven + canvas) | {solutionId} → [{kind, id, name, uniquename}] | **CRÉATION** (appmodules 80 + canvasapps 300 via solutioncomponents) |
| `app.inspect` | Détail d'une app (appmodule : sitemap + appelements + appsettings ; canvas : name, status) | {appId, kind} → détails | **CRÉATION** (appmodules/appmodulexml, appelements, appsettings, canvasapps) |
| `webresource.list` | Webresources d'une solution | {solutionId} → [{id, name, type}] | **EXISTS côté CLI** (`listResource("webresource")`), pas dans le registre → **CRÉATION** du contrôleur, service existant |
| `webresource.inspect` | Métadonnées + contenu (base64) d'une webresource | {webResourceId} → {meta, content} | **CRÉATION** (webresourceset ; contenu borné par maxChars output budget) |
| `view.list` | Vues (savedqueries) d'une solution | {solutionId} → [{id, name, target}] | **CRÉATION** (savedqueries via solutioncomponents type 26) |
| `optionset.list` | Optionsets globaux d'une solution + valeurs | {solutionId} → [{id, name, options[]}] | **CRÉATION** (GlobalOptionSetDefinitions via solutioncomponents type 9) |
| `role.list` | Rôles + field security profiles d'une solution | {solutionId} → [{kind, id, name}] | **CRÉATION** (roles 20 + fieldsecurityprofiles 70) |
| `connection-reference.list` | Références de connexion d'une solution | {solutionId?} → refs | **EXTENSION** (`connection-references/repository.ts` : corriger le filtre 372 → 10156/filtrer par `_solutionid_value` sur connectionreferences — bug live §1.4.1) |
| `environment-variable.list` | Variables d'env (définitions + valeurs) | {solutionId?} → defs+values | **EXTENSION** (scope optionnel solution via solutioncomponents 380 ; service `environment-variables/repository.ts` existant) |
| `flow.list` | Flows — scope solution optionnel | {solutionId?} → flows | **EXTENSION** (`flows/repository.ts:listFlows` + filtre solutioncomponents 29, pattern `workspace/indexer.ts:63`) |
| `bot.list` | Agent Copilot + composants d'une solution | {solutionId} → bot + components | **CRÉATION** (bots/botcomponents via solutioncomponents ; Odyssée = bon spécimen, 21 lignes) |

**Palier 1 : 18 commandes — 3 EXISTS, 6 EXTENSIONS, 9 CRÉATIONS** (toutes READ, toutes immédiatement implémentables sur `dv`/`allPages` existants ; réutilisation du pattern chunks() de résolution de noms).

### Palier 2 — Gestion : composants, publication, lignes (WRITE/CRITICAL)

| Commande | Description | Effect | Entrée → sortie | Service |
|---|---|---|---|---|
| `solution.create` | Créer une solution unmanaged | WRITE | {uniquename, friendlyName, publisherId, version?} → {solutionId} | **CRÉATION** (POST solutions ; les publishers se lisent via `publishers`) |
| `solution.component.add` | Ajouter un composant existant à une solution unmanaged | WRITE | {solutionId, componentType, objectId, addRequiredComponents?} → {solutioncomponentid} | **CRÉATION** (action AddSolutionComponent via dv POST ; mirror pac `add-solution-component`) |
| `solution.component.remove` | Retirer un composant d'une solution unmanaged (l'objet reste) | WRITE | {solutionId, componentType, objectId} → ok | **CRÉATION** (action RemoveSolutionComponent) |
| `solution.publish` | Publier les customizations (ciblé par solution ou tout) | WRITE | {solutionId?} → ok (+ suivi async si long) | **CRÉATION** (PublishXml ParameterXml ; PublishAllXml si pas de solutionId — question §5) |
| `table.row.list` | Lister les lignes d'une table (filtres $select/$filter contrôlés) | READ | {entitySet, select?, filter?, top?} → rows | **CRÉATION** (généralisation dv/allPages avec whitelist de sécurité ; réutilise query.ts) |
| `table.row.get` | Lire une ligne | READ | {entitySet, id, select?} → row | **CRÉATION** |
| `table.row.create` | Créer une ligne | **CRITICAL** | {entitySet, fields} → {id} | **CRÉATION** (confirmWrite + confirmCritical ; le serveur MCP officiel le fait sans double garde — Operator fait mieux) |
| `table.row.update` | Mettre à jour une ligne (ETag `If-Match` obligatoire) | **CRITICAL** | {entitySet, id, etag, fields} → ok | **CRÉATION** (pattern ETag déjà gravé dans flows/repository.updateClientData) |
| `table.row.delete` | Supprimer une ligne | **BLOQUÉ** | — | Conforme à la décision existante : deleteRow reste désactivé (`CRITICAL_BRICK_DISABLED`). Aucune commande exposée. |
| `table.create` | Créer une table (schéma) | **CRITICAL** | {logicalName, displayName, primaryName?, columns[]} → {metadataId} | **CRÉATION** (POST EntityDefinitions + Attributes) — lourd, à découper |
| `table.column.add` | Ajouter une colonne à une table | **CRITICAL** | {logicalName, column} → ok | **CRÉATION** (POST EntityDefinitions(id)/Attributes) |
| `environment-variable.value.set` | Définir la valeur courante d'une variable (upsert) | WRITE | {schemaName, value} → {valueId} | **CRÉATION** (POST environmentvariablevalues / PATCH ; le service de résolution existe déjà côté lecture) |
| `webresource.upload` | Créer/mettre à jour une webresource + publish | WRITE | {name, type, contentBase64} → {id} | **CRÉATION** (POST webresourceset + PublishXml) |
| `flow.*` (créer/muter/rollback) | Déjà couvert | WRITE | — | **EXISTS** (`flow.create` réel, flow.apply/rollback catalogOnly à implémenter au fil de l'eau — hors périmètre strict de 3.5) |
| `solution.delete` | Supprimer une solution unmanaged | **CRITICAL** | {solutionId} → ok | **CRÉATION** (DELETE solutions) — conditionné à la question §5 (détruire = non par défaut ?) |

**Palier 2 : ~13 commandes actives — 1 EXISTS, 12 CRÉATIONS** (les CRITICAL doublent la policy existante `confirmWrite` + `confirmCritical` ; deleteRow absent par design).

### Palier 3 — Export / import / source pack (CRITICAL, à trancher)

| Commande | Description | Effect | Service |
|---|---|---|---|
| `solution.export` | Exporter une solution en zip (unmanaged et/ou managed) → `output/exports/` | **CRITICAL** | **CRÉATION** (action ExportSolution → base64 → artifact-policy classification) |
| `solution.import` | Importer un zip dans l'environnement + suivi `importjobs` | **CRITICAL** | **CRÉATION** (action ImportSolution + polling importjobs ; l'async est le vrai sujet) |
| `solution.import.status` | Suivre un import en cours (progress, erreurs par composant) | READ | **CRÉATION** (importjobs) — l'enseignement XrmToolBox §3.3 |
| `solution.unpack` / `solution.pack` | Dossier source (YAML nouveau format ou XML legacy) ↔ zip | CRITICAL | **CRÉATION conditionnelle** — requiert `pac` en subprocess (question §5.3) ; ne pas réimplémenter SolutionPackager |
| `solution.version` | Incrémenter la version (pattern `pac solution version`) | WRITE | **CRÉATION** (PATCH solutions version) — utile avant chaque export |

**Palier 3 : 4-6 commandes — CRÉATIONS**, fortement dépendant des arbitrages §5 (binaire vs source, subprocess pac ou non).

---

## 5. Les questions qui restent (à trancher par Alexis)

> **ARBITRAGES ALEXIS — 2026-12-01 (soir)** : Q6 → **correctif immédiat** (tranche dédiée, worktree séparé). Q5 → **tables standard affichées avec marqueur** `isCustom` (rien de silencieux). Q9 → **étendre les fichiers existants** (solution-explorer.ts / resources.ts), pas de nouveau dossier ; l'organisation du registre reste par domaine (solution.*, table.*… — presque tout vit dans une solution). Q8 → **arborescence portail dès le palier 1** (lecture site → pages, pas un listing brut). Les autres (Q1-Q4, Q7) restent ouvertes pour leurs paliers respectifs (2-3).

1. **Solutions managed** : les opérations de gestion (add/remove component, publish, delete) ne s'appliquent qu'aux unmanaged. Odyssée est unmanaged — gère-t-on `ismanaged = true` en lecture seule + avertissement, ou refuse-t-on toute écriture ?
2. **Publication « all hands »** : `PublishAllXml` publie TOUT l'environnement (au-delà de la solution). Autorise-t-on `solution.publish` sans solutionId (via PublishAllXml), ou restreint-on au PublishXml ciblé par paramètre XML ? Ma recommandation : ciblé uniquement au début.
3. **Palier 3 binaire vs source** : export zip pur (API seule, pas de dépendance externe) ou dossier source (YAML) via subprocess `pac` ? Le repo est « no binary pushed hors pipeline » — un zip Dataverse dans `output/` est-il acceptable au titre d'artefact local (à classer DIAGNOSTIC/RECOVERY par artifact-policy) ?
4. **CRUD de lignes** : le serveur MCP officiel expose create/update/delete_record. Operator ne fait ni delete (décision gravée). Confirme-t-on create/update CRITICAL sans delete, même pour des tables de config ? (Les négatifs sont obligatoires : chaque commande CRITICAL doit prouver son refus sans confirmation.)
5. **Tables standard dans l'inventaire** (systemuser, contact, sharepoint*) : les afficher systématiquement avec marqueur, ou behind un flag `includeStandard` ?
6. **Correction du bug 372** (connection references invisibles via le filtre componenttype actuel) : correctif immédiat dans une tranche dédiée (impact : `connection-reference.list` + workspace index), ou fondu dans le palier 1 ?
7. **Flows classic (category 1-4)** : Odyssée n'a que des modern flows (cat 5). Les commandes flow.* doivent-elles filtrer cat 5 partout (statu quo repo) ?
8. **Scope bot / Power Pages** : bot.list est facile (21 lignes), mais appactions (267) et powerpagecomponents (299) dominent le volume d'Odyssée. Un listing brut par pages suffit-il, ou faut-il une vraie lecture « portail » (arborescence site → pages) en palier 1+ ?
9. **Où vit le code** : nouveau dossier `src/lib/solutions/` (components, publish, export/import) + contrôleurs `src/application/controllers/` ; ou étendre `solution-explorer.ts`/`resources.ts` existants ? Ma recommandation : nouveau `src/lib/solutions/`, les fichiers existants restent en place (diff minimal), la carte est mise à jour.

---

## 6. Découpage suggéré en tranches (une brique vérifiable par session)

1. **T1 — La map des types** : extension de `solution-explorer.ts` (optionset 90 valeurs + EntityDefinitions ObjectTypeCode, cache par exécution) + extension `solution.explore` : 818/818 composants typés, plus aucun `unknown` sur Odyssée. Gate : explore Odyssée = 27 types, counts §1.2 exacts.
2. **T2 — Le bug 372** : ✅ **décidé correctif immédiat** — tranche dédiée (filtre `_solutionid_value` direct sur connectionreferences) + test négatif (372 sur ce tenant → 0 vs 7 via nouveau pattern).
3. **T3 — Palier 1 lecture** : `solution.component.list` + `table.list`/`table.inspect` (la plus grosse valeur). Gates : 22 tables Odyssée avec custom/standard, colonnes agl_demande complètes.
4. **T4 — Palier 1 suite** : app/webresource/view/optionset/role/bot.list (même mécanique, dictionnaire de selects testé — §1.4.4) + **lecture arborescente Power Pages** (décision Alexis : site → pages dès le palier 1, pas un listing brut — les 299 powerpagecomponents et le site 10414 se lisent en hiérarchie).
5. **T5 — Palier 2 encadré** : solution.create/component.add/remove/publish (WRITE, unmanaged only) + négatifs (managed → refus, sans confirmWrite → refus).
6. **T6 — CRITICAL lignes** : table.row.create/update avec double confirmation + ETag ; preuves de rejet.
7. **T7+ — Palier 3** : après arbitrage Q3.

---

## 7. Sources

- Live Dataverse v9.2 (tenant dev AGL) : `solutions`, `solutioncomponents`, `GlobalOptionSetDefinitions(Name='componenttype')`, `EntityDefinitions`, entitysets par type — requêtes read-only du 2026-12-01.
- Repo : `.vibe/plans/code-map.md` (baseline 2.4.1.8.2), `docs/cartographie-odyssee.md`, code cité in-line (`src/lib/…`, `src/application/…`).
- Microsoft Learn : solutioncomponent entity reference ; solution API (ImportSolution, ExportSolution, CloneAsSolution, CloneAsPatch) ; PublishXml/PublishAllXml actions ; AddSolutionComponent/RemoveSolutionComponent requests ; Dataverse MCP Server reference (GA + preview tools) ; Power Apps MCP Server (preview) ; Solution YAML source control format ; pac solution commands.
- GitHub : `hydr/dataverse-modelling-mcp`, `michsob/powerplatform-mcp`.
- XrmToolBox : `_n.SolutionManager`, `MscrmTools.SolutionImport`.
