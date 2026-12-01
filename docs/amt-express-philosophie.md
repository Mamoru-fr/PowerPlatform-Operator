# AMT-Express — philosophie back-end et reprise pour Power Operator

*Analyse du repo Mamoru-fr/AMT-Express (clone shallow, 2026-11-30).*

## Le pattern AMT (lib/)

    action (Server Action, FormData)  → point d'entrée, parse + redirect, zéro métier
    controller (classe statique)      → validation + auth + try/catch → renvoie TOUJOURS ActionResponse<T>
    service (classe statique)         → logique métier pure, interface XxxInput par opération
    db (Drizzle)                      → accès données

Contrat central (lib/types/action-response.ts) :
    type ActionResponse<T> =
      | { success: true; data: T }
      | { success: false; error: string; code?: string; details?: unknown };
    ErrorCodes = { RIDE_NOT_FOUND, VALIDATION_ERROR, UNAUTHORIZED, ... } as const;

Tests : test/unit (actions, components, controllers, services, mocks complets)
        test/integration (DB mockée) + TESTS_REPORT.md.

## Mapping AMT → Power Operator

| AMT-Express | Power Operator | Verdict |
|---|---|---|
| Server Action | handler CLI (src/cli/index.ts) | déjà en place (couche apps) |
| Controller | — MANQUANT : le CLI orchestre tout inline | **À CRÉER : couche commands/** |
| Service | compiler, flows, workspace, bricks... | déjà en place |
| ActionResponse<T> + ErrorCodes | DvResult<T> (isolé) + ERROR_CATALOG (D6, 42 codes) | **GÉNÉRALISER : CommandResult<T> unifié** |
| validations/ Zod | compiler/validate.ts | déjà en place |
| test pyramid | vitest (37) + 27 suites + live | déjà en place |
| PROJET.md source de vérité | JOURNAL.md + README v3 | déjà en place |

## Recommandation (à valider par Alexis)

1. **Adopter le contrat de commande unifié** (dec. D9 proposée) :
   type CommandResult<T> = { ok: true; data: T } | { ok: false; code: string; message: string; suggestion?: string; details?: unknown }
   - les codes = ERROR_CATALOG (D6) — l'AMT fait déjà ça avec ErrorCodes
   - chaque commande CLI renvoie ce contrat → testable sans réseau, et l'UI (Phase 4) consommera EXACTEMENT le même appel
2. **La couche commands/** = le pattern Controller d'AMT : un contrôleur par domaine (flow, solution, workspace, auth...) qui valide ses entrées puis délègue. Le squelette application/command.ts (Command<TInput, TOutput, ApplicationContext>) attend ça depuis A1.
3. **Ne pas reprendre** : les classes statiques AMT (chez nous, fonctions exportées + registre — plus fonctionnel, cohérent avec l'existant) ; Zod (validate.ts suffit, une dépendance de moins) ; Better-Auth (D7 décide autrement).

## Où ça se branche

- M2-c/d/e (cycles) : SANS changement — le pattern se pose au-dessus.
- Après M2 (zéro cycle) : la couche commands/ = 1-2 tranches (réfactor CLI handler → controllers + CommandResult), AVANT la Phase 3/4. C'est la couture qui rendra l'UI triviale.

