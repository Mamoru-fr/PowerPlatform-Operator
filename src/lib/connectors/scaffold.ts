/**
 * C2.3 — connector:scaffold : le squelette complet d'une brique OpenAPI
 * dédiée, généré depuis son contrat réel. La compilation et la validation
 * sont gratuites : une entrée dans NATIVE_OPENAPI_BRICKS + REQUIRED_PARAMETERS
 * branche compileNativeOpenApi et validateNativeOpenApiNode (le contrat
 * donor). L'IA relève le contrat, le scaffold écrit les blocs, l'humain colle.
 */

export interface ScaffoldInput {
    /** Identifiant de la brique : famille.Opération (ex : excel.CreateTable). */
    brickId: string;
    /** Libellé lisible (ex : « Create table »). */
    label: string;
    /** Famille (ex : excel) — sert au fichier et au commentaire. */
    family: string;
    /** apiId complet du connecteur (ex : /providers/Microsoft.PowerApps/apis/shared_excelonlinebusiness). */
    apiId: string;
    /** operationId de l'opération (ex : CreateTable). */
    operationId: string;
    /** Nom de référence API (ex : shared_excelonlinebusiness). */
    connectionName: string;
    /** Paramètres requis du contrat donor (ex : ["source", "table/name"]). */
    requiredParameters?: string[];
    /** Exemple de parameters pour la fixture de matrice. */
    sampleParameters?: Record<string, unknown>;
}

export interface ScaffoldOutput {
    operationHost: string;
    nativeBricks: string;
    requiredParameters: string;
    manifest: string;
    fixtureJson: string;
    instructions: string[];
}

const BRICK_ID_PATTERN = /^[a-z][a-z0-9]*\.[A-Za-z0-9_]+$/;

export function scaffoldBrick(input: ScaffoldInput): ScaffoldOutput {
    if (!BRICK_ID_PATTERN.test(input.brickId)) {
        throw new Error(`Invalid brick id '${input.brickId}': expected family.Operation (lowercase family, ex: excel.CreateTable).`);
    }
    if (!input.operationId || !input.connectionName || !input.apiId) {
        throw new Error("operationId, connectionName and apiId are required to scaffold a brick.");
    }

    const required = input.requiredParameters ?? [];
    const operationHost = `    ${input.operationId}: { apiId: "${input.apiId}", connectionName: "${input.connectionName}" },`;
    const nativeBricks = `    ["${input.brickId}", "${input.operationId}"],`;
    const requiredParameters = `    ${input.operationId}: [${required.map((parameter) => JSON.stringify(parameter)).join(", ")}],`;
    const manifest = `    native("${input.brickId}", "${input.label}", "${input.family}", "MEDIUM", ["OpenApiConnection"]),`;

    const fixture = {
        version: 1,
        kind: "workflow",
        metadata: { sourceId: `compiler-${input.family}-${input.operationId}`, name: `compiler-${input.family}-${input.operationId}` },
        nodes: [
            { id: "trigger", brick: "core.manualTrigger", label: "trigger", support: "native", risk: "LOW", config: {} },
            { id: "action", brick: input.brickId, label: "action", support: "native", risk: "MEDIUM",
                config: { parameters: input.sampleParameters ?? Object.fromEntries(required.map((parameter) => [parameter, "TODO"])), host: { apiId: input.apiId, operationId: input.operationId, connectionName: input.connectionName } } },
        ],
        edges: [],
        warnings: [],
        risk: "LOW",
    };
    const fixtureJson = JSON.stringify(fixture, null, 4);

    const instructions = [
        `1. ${"src/lib/bricks/microsoft/compiler.ts"} — coller dans OPERATION_HOSTS :`,
        operationHost,
        `2. même fichier — ajouter dans NATIVE_OPENAPI_BRICKS (Map) :`,
        nativeBricks,
        `3. même fichier — ajouter dans REQUIRED_PARAMETERS (contrat donor, la validation en découle) :`,
        requiredParameters,
        `4. ${"src/lib/bricks/sdk.ts"} — coller dans le registre bricks :`,
        manifest,
        `5. ${"src/lib/compiler/fixtures-bundle.ts"} — ajouter la fixture (nom : compiler-${input.family}-${input.operationId}.json) :`,
        fixtureJson,
        `6. ${"src/lib/compiler/matrix/registry.ts"} — le cas de matrice (fixture + negative) ;`,
        `7. ${"src/lib/compiler/fixtures-sweep-regression.ts"} — déclarer la fixture (valid + invalid) ;`,
        `8. Puis : npm run fixtures:generate && npm run regression:matrix && gates complets.`,
    ];

    return { operationHost, nativeBricks, requiredParameters, manifest, fixtureJson, instructions };
}
