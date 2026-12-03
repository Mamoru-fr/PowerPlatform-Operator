# src/tests — organisation des tests

Trois niveaux, un seul principe : la CI prouve, elle ne suppose pas.

| Niveau | Où | Socle | Vitesse |
|---|---|---|---|
| **Unitaires** — fonction par fonction, négatifs obligatoires | `unit/*.test.ts` | Vitest (`pnpm run test`) | ~180 ms |
| **Intégration / contrats** — suites d'anti-régression (27) | `src/**/*-regression.ts` (co-localisés) | scripts tsx via wrappers `scripts/` | secondes |
| **E2E live** — environnement Dataverse réel | suites live (dataverse, workspace-cache, live-solution, code-first) | workflow `live.yml` (credential déléguée D7) | minutes |

Les futurs tests scriptés (ceux qui ne peuvent pas tourner en Vitest, par
exemple branchés sur du réseau simulé ou des artefacts lourds) vivront ici,
dans `src/tests/`, jamais à la racine des modules.

- Un test qui ne prouve pas de **rejet** pour un cas invalide n'est pas fini.
- Les tests unitaires ne touchent **jamais** le réseau ni les fixtures.
