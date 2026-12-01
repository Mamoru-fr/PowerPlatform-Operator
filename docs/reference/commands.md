# Catalogue des commandes (généré)

> **Généré depuis le registre réel** (`npm run docs:reference`) — ne pas éditer à la main.
> 37 commandes enregistrées. Effect = READ (lecture) / WRITE (confirmation requise) / CRITICAL (double confirmation).

| Commande | Effect | Description |
|---|---|---|
| `brick.list` | READ | List Operator bricks. |
| `compile.build` | READ | Compile IR to local Power Automate artifacts. |
| `compile.probe` | WRITE | Temporarily probe compiler output and rollback. |
| `compile.roundtrip` | READ | Run local semantic compiler round-trip. |
| `compile.validate` | READ | Validate compilable IR locally. |
| `connection-reference.list` | READ | List environment or solution connection references. |
| `connection-reference.resolve` | READ | Resolve one connection reference for a connector. |
| `connection.list` | READ | List the environment's solution connection references. |
| `connector.inspect` | READ | Inspect connector recognition. |
| `environment-variable.list` | READ | List Dataverse environment variable definitions and effective values. |
| `environment-variable.resolve` | READ | Resolve one Dataverse environment variable by schema name. |
| `flow.apply` | WRITE | Apply a planned flow mutation. |
| `flow.create` | WRITE | Create a new draft cloud flow from an Operator IR (write). |
| `flow.graph` | READ | Build a flow graph. |
| `flow.inspect` | READ | Inspect one cloud flow. |
| `flow.list` | READ | List cloud flows. |
| `flow.plan` | READ | Diff the proposed IR against the live flow (no write). |
| `flow.rollback` | WRITE | Rollback an applied flow mutation. |
| `impact.inspect` | READ | Inspect inverse resource impact. |
| `integration.add` | WRITE | Add one compiled action to a disposable live flow, verify read-back, then restore. |
| `ir.import` | READ | Import a workflow to Operator IR. |
| `ir.validate` | READ | Validate one Operator IR locally. |
| `operator.whoami` | READ | Identify the authenticated account and tenant. |
| `snapshot.create` | READ | Capture the current flow definition into the local snapshot store. |
| `snapshot.derive` | READ | Create a local diagnostic variant from a snapshot (offline). |
| `snapshot.diff` | READ | Compare two stored flow snapshots (semantic view). |
| `snapshot.diff.raw` | READ | Compare raw clientdata for two snapshots. |
| `snapshot.import` | READ | Import local clientdata into the snapshot store (fetches the live flow name — auth required). |
| `snapshot.inspect` | READ | Inspect one stored flow snapshot. |
| `snapshot.list` | READ | List stored flow snapshots (optionally filtered by flow). |
| `snapshot.restore` | WRITE | Restore a selected snapshot after creating a safety snapshot. |
| `solution.context` | READ | Build solution context. |
| `solution.explore` | READ | Explore solution components. |
| `solution.inspect` | READ | Inspect a solution. |
| `solution.list` | READ | List solutions. |
| `workspace.graph` | READ | Build a workspace graph. |
| `workspace.index` | READ | Build or refresh a solution workspace index. |
