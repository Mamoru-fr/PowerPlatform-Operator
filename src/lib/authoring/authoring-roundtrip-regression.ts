import { parseFlowYaml } from "./yaml-parser.js";
import { irToYaml } from "./yaml-exporter.js";
import { validateCompilableIR } from "../compiler/validate.js";
import { compileIR } from "../compiler/build.js";
import { roundtripIR } from "../compiler/roundtrip.js";

/**
 * Gate offline : le cycle d'authoring doit rester équivalent de bout en bout.
 * YAML -> IR -> clientData -> re-import -> IR : la sémantique ne doit JAMAIS
 * bouger (c'est cette équivalence qui autorise le push live).
 * Toute régression ici = rouge CI, pas un script jetable.
 */

const YAML_WITH_FOREACH_AND_CONDITION = `
name: Flow de test authoring
trigger:
  id: "trigger:manual"
  brick: core.manualTrigger
  config: {}
actions:
  - id: "actions/get_items"
    brick: core.parseJson
    config: { content: "@{triggerBody()}" }
  - id: "actions/Process_items"
    brick: control.foreach
    config: { foreach: "@createArray('A','B')" }
    actions:
      - id: "actions/Current_item"
        brick: core.compose
        config: { value: "@item()" }
      - id: "actions/Named_item"
        brick: core.compose
        config: { value: "@items('Process_items')" }
  - id: "actions/check_status"
    brick: control.condition
    config: { expression: "@equals(string('a'), 'a')" }
    branches:
      - name: "true"
        actions:
          - id: "actions/status_ok"
            brick: core.compose
            config: { value: "OK" }
      - name: "false"
        actions:
          - id: "actions/status_ko"
            brick: core.compose
            config: { value: "KO" }
`;

function expect(condition: unknown, message: string): void {
    if (!condition) {
        throw new Error(`FAIL: ${message}`);
    }
}

function run(): void {
    // 1. parse -> IR valide pour le compilateur
    const ir = parseFlowYaml(YAML_WITH_FOREACH_AND_CONDITION);
    expect(ir.nodes.length === 8, `8 noeuds attendus, reçu ${ir.nodes.length}`);
    const validation = validateCompilableIR(ir);
    expect(validation.valid, `IR non compilable : ${validation.issues.map((i) => i.code).join(", ")}`);

    // 2. compile -> clientData (forme : { properties: { definition }, schemaVersion })
    const compiled = compileIR(ir);
    const definition = (compiled.clientDataObject as { properties: { definition: { actions: Record<string, unknown> } } })
        .properties.definition;
    const actions = definition.actions;
    expect(Object.keys(actions).length >= 1, "aucune action dans le clientData compilé");
    expect(JSON.stringify(actions).includes("check_status"), "condition absente du clientData");
    expect(JSON.stringify(actions).includes("Current_item"), "compose du foreach absent du clientData");

    // 3. round-trip compile -> re-import : EQUIVALENT (le sésame du push)
    const report = roundtripIR(ir);
    expect(report.equivalent, `round-trip non équivalent : ${report.differences.join(" ; ")}`);

    // 4. aller-retour YAML : export -> re-parse -> mêmes noeuds/bricks (ordre indifférent)
    const yaml = irToYaml(ir);
    const irPrime = parseFlowYaml(yaml);
    const bricksPrime = new Map(irPrime.nodes.map((n) => [n.id, n.brick]));
    const bricks = new Map(ir.nodes.map((n) => [n.id, n.brick]));
    expect(
        bricksPrime.size === bricks.size &&
        [...bricks].every(([id, brick]) => bricksPrime.get(id) === brick),
        "aller-retour YAML a perdu des noeuds ou des bricks",
    );

    console.log("PASS: authoring round-trip — parse, compile, round-trip équivalent, aller-retour YAML sans perte");
}

try {
    run();
} catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
}
