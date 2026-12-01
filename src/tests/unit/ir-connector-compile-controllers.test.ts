import { describe, expect, it, vi, beforeEach } from "vitest";
import type { AccessToken } from "@azure/identity";

// Mock du repository : aucun appel réseau réel dans ces tests.
const getFlowMock = vi.hoisted(() => vi.fn());
vi.mock("../../lib/flows/repository.js", () => ({
    getFlow: (...args: unknown[]) => getFlowMock(...args),
}));

import { runCommand } from "../../application/run.js";
import type { ApplicationContext } from "../../application/context.js";
import type { CommandResult } from "../../application/result.js";
import { OperatorError } from "../../lib/core/errors.js";
import type { OperatorIR } from "../../lib/ir/model.js";
import { parseFlowYaml } from "../../lib/authoring/yaml-parser.js";
import { compileIR } from "../../lib/compiler/build.js";
import type { IRImportOutput } from "../../application/controllers/ir.js";
import type { ConnectorInspectionReport } from "../../lib/connectors/inspect.js";
import type { CompileArtifact } from "../../lib/compiler/model.js";
import type { CompileRoundtripOutput } from "../../application/controllers/compile.js";

const FLOW_ID = "a96ba763-2cf7-7e31-cb44-026a8a01cb1e";

const context: ApplicationContext = {
    auth: {
        tokenProvider: {
            async getToken(): Promise<AccessToken> {
                throw new Error("offline test — no token expected");
            },
            clearMemoryCache(): void {
                /* offline test */
            },
        },
    },
};

function minimalClientdata(actionValue: string): string {
    return JSON.stringify({
        properties: {
            connectionReferences: {},
            definition: {
                parameters: {
                    $connections: { "value": {} },
                },
                triggers: { manual: { type: "Request", kind: "Button", inputs: {} } },
                actions: {
                    Compose: {
                        type: "Compose",
                        runAfter: {},
                        inputs: actionValue,
                    },
                },
            },
        },
        schemaVersion: "1.0.0.0",
    });
}

const liveFlow = {
    etag: "W/\"123\"",
    body: { workflowid: FLOW_ID, name: "Flow test", statecode: 0, statuscode: 1, modifiedon: "2026-12-01T10:00:00Z", clientdata: minimalClientdata("@'premier'") },
};

function minimalIR(): OperatorIR {
    return {
        version: 1,
        kind: "workflow",
        metadata: { sourceId: "test-flow", name: "Test flow" },
        nodes: [
            { id: "trigger", brick: "core.manualTrigger", label: "Manual", support: "native", risk: "LOW", config: {} },
            { id: "compose", brick: "core.compose", label: "Compose", support: "native", risk: "LOW", config: {} },
        ],
        edges: [{ from: "trigger", to: "compose", kind: "control" }],
        warnings: [],
        risk: "LOW",
    };
}

/** YAML authoring réel (leçon C1) : le clientdata compilé porte un connecteur OpenAPI SharePoint. */
const YAML_WITH_CONNECTIONS = `
name: "224590 - Connexion branchée"
connections:
  shared_sharepointonline: agl_sharedsharepointonline_b543e
trigger:
  id: "trigger:manual"
  brick: core.manualTrigger
  config: {}
actions:
  - id: "actions/share_link"
    brick: sharepoint.CreateSharingLink
    config:
      parameters:
        dataset: "https://agl.example.sharepoint.com/sites/odyssee"
        id: "file-guid-1"
        table: "Documents"
        permission/scope: "Anonymous"
        permission/type: "View"
      host:
        apiId: "/providers/Microsoft.PowerApps/apis/shared_sharepointonline"
        operationId: "CreateSharingLink"
        connectionName: "shared_sharepointonline"
`;

async function run<TOutput, TInput = unknown>(id: string, input: TInput): Promise<CommandResult<TOutput>> {
    return runCommand<TInput, TOutput>(id, input, { context });
}

describe("contrôleurs ir.import / connector.inspect (offline — mock repository)", () => {
    beforeEach(() => {
        getFlowMock.mockReset();
        getFlowMock.mockResolvedValue(liveFlow);
    });

    it("ir.import renvoie l'IR importée et sa validation", async () => {
        const result = await run<IRImportOutput>("ir.import", { flowId: FLOW_ID });
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data.ir.metadata.sourceId).toBe(FLOW_ID);
            expect(result.data.ir.metadata.name).toBe("Flow test");
            expect(result.data.ir.nodes.length).toBe(2);
            expect(result.data.validation).toBeDefined();
        }
        expect(getFlowMock).toHaveBeenCalledWith(FLOW_ID);
    });

    it("ir.import sans flowId est refusé (négatif)", async () => {
        const result = await run<IRImportOutput>("ir.import", {});
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("FLOW_ID_MISSING");
        }
    });

    it("ir.import remonte le code catalogué d'un flow introuvable (négatif)", async () => {
        getFlowMock.mockRejectedValue(new OperatorError("FLOW_NOT_FOUND", "Dataverse 404: not found"));
        const result = await run<IRImportOutput>("ir.import", { flowId: "00000000-0000-0000-0000-000000000000" });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("FLOW_NOT_FOUND");
        }
    });

    it("connector.inspect compile le YAML authoring et reconnaît le connecteur SharePoint", async () => {
        const compiled = compileIR(parseFlowYaml(YAML_WITH_CONNECTIONS));
        getFlowMock.mockResolvedValue({
            etag: "W/\"123\"",
            body: { workflowid: FLOW_ID, name: "224590 - Connexion branchée", statecode: 0, statuscode: 1, modifiedon: "2026-12-01T10:00:00Z", clientdata: compiled.clientdata },
        });
        const result = await run<ConnectorInspectionReport>("connector.inspect", { flowId: FLOW_ID });
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data.count).toBe(1);
            expect(result.data.connectors[0]?.recognized?.brick).toBe("sharepoint.CreateSharingLink");
        }
    });

    it("connector.inspect sans flowId est refusé (négatif)", async () => {
        const result = await run<ConnectorInspectionReport>("connector.inspect", {});
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("FLOW_ID_MISSING");
        }
    });
});

describe("contrôleurs compile.build / compile.roundtrip (offline, pur)", () => {
    it("compile.build compile un IR minimal en artefact clientdata", async () => {
        const result = await run<CompileArtifact>("compile.build", minimalIR());
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data.report.validation.valid).toBe(true);
            expect(result.data.clientdata.length).toBeGreaterThan(0);
            expect(result.data.definition.triggers).toBeDefined();
        }
    });

    it("compile.build répond COMPILE_NOT_COMPILABLE pour un IR sans trigger (négatif)", async () => {
        const noTrigger = minimalIR();
        noTrigger.nodes = noTrigger.nodes.filter((node) => node.id !== "trigger");
        const result = await run<CompileArtifact>("compile.build", noTrigger);
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("COMPILE_NOT_COMPILABLE");
            expect(result.suggestion).toBeTruthy();
        }
    });

    it("compile.roundtrip prouve l'équivalence sémantique sur un IR minimal", async () => {
        const result = await run<CompileRoundtripOutput>("compile.roundtrip", minimalIR());
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data.equivalent).toBe(true);
            expect(result.data.differences).toHaveLength(0);
        }
    });

    it("compile.roundtrip répond COMPILE_NOT_COMPILABLE pour un IR non compilable (négatif)", async () => {
        const noTrigger = minimalIR();
        noTrigger.nodes = noTrigger.nodes.filter((node) => node.id !== "trigger");
        const result = await run<CompileRoundtripOutput>("compile.roundtrip", noTrigger);
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("COMPILE_NOT_COMPILABLE");
        }
    });

    it("ir.import / connector.inspect / compile.build / compile.roundtrip sont enregistrés comme contrôleurs réels (plus catalogOnly)", async () => {
        const { getCommandRegistry } = await import("../../application/default-registry.js");
        const registry = getCommandRegistry();
        for (const id of ["ir.import", "connector.inspect", "compile.build", "compile.roundtrip"]) {
            const descriptor = registry.list().find((command) => command.id === id);
            expect(descriptor).toBeDefined();
            expect(descriptor?.help?.catalogOnly).toBe(false);
        }
    });
});
