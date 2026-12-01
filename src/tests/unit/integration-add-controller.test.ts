import "./write-test-store.js";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { sha256 } from "../../lib/core/hash.js";
import type { OperatorIR } from "../../lib/ir/model.js";
import type { IntegrationReport } from "../../lib/operations/integration/add-probe.js";

// Mocks : Dataverse + résolutions de dépendances (connexion, variables d'env).
const getFlowMock = vi.hoisted(() => vi.fn());
const updateClientDataMock = vi.hoisted(() => vi.fn());
vi.mock("../../lib/flows/repository.js", () => ({
    getFlow: (...args: unknown[]) => getFlowMock(...args),
    updateClientData: (...args: unknown[]) => updateClientDataMock(...args),
}));
const resolveConnectionMock = vi.hoisted(() => vi.fn());
vi.mock("../../lib/connection-references/repository.js", async (importOriginal) => ({
    // flowConnectionReferenceValue est une fonction pure : on garde la vraie.
    ...(await importOriginal<typeof import("../../lib/connection-references/repository.js")>()),
    resolveEnvironmentConnectionReference: (...args: unknown[]) => resolveConnectionMock(...args),
}));
const listEnvironmentVariablesMock = vi.hoisted(() => vi.fn());
vi.mock("../../lib/environment-variables/repository.js", () => ({
    listEnvironmentVariables: (...args: unknown[]) => listEnvironmentVariablesMock(...args),
}));

import { runCommand } from "../../application/run.js";
import { getCommandRegistry } from "../../application/default-registry.js";
import { FIXTURES } from "../../lib/compiler/fixtures-bundle.js";

const FLOW_ID = "a96ba763-2cf7-7e31-cb44-026a8a01cb1e";

// Fixture contractuelle du bundle : dataverse.listRows compilable (matrice PASS).
// Le nom du fixture est aligné sur le flow live (garde d'identité du probe).
const fixtureIR = (): OperatorIR => {
    const fixture = JSON.parse(FIXTURES["compiler-dataverse.json"]) as OperatorIR;
    return { ...fixture, metadata: { ...fixture.metadata, name: "Flow test" } };
};

function liveClientdata(): string {
    return JSON.stringify({
        properties: {
            connectionReferences: {},
            definition: {
                parameters: { $connections: { value: {} } },
                triggers: { manual: { type: "Request", kind: "Button", inputs: {} } },
                actions: {
                    Compose: { type: "Compose", runAfter: {}, inputs: "ancre" },
                },
            },
        },
        schemaVersion: "1.0.0.0",
    });
}

const binding = {
    id: "ref-1",
    logicalName: "agl_sharedcommondataserviceforapps_cdf1f",
    displayName: "Dataverse",
    connectorId: "/providers/Microsoft.PowerApps/apis/shared_commondataserviceforapps",
    connectionId: "6cdf1540-0000-0000-0000-000000000000",
    solutionIds: [],
};

describe("contrôleur integration.add (WRITE — ajoute, vérifie le read-back, restaure)", () => {
    let live: { name: string; clientdata: string };

    beforeEach(() => {
        live = { name: "Flow test", clientdata: liveClientdata() };
        getFlowMock.mockReset();
        updateClientDataMock.mockReset();
        resolveConnectionMock.mockReset();
        listEnvironmentVariablesMock.mockReset();
        getFlowMock.mockImplementation(async () => ({
            etag: 'W/"1"',
            body: { workflowid: FLOW_ID, name: live.name, clientdata: live.clientdata },
        }));
        updateClientDataMock.mockImplementation(async (_flowId: string, clientdata: string) => {
            live.clientdata = clientdata;
        });
        resolveConnectionMock.mockResolvedValue(binding);
        listEnvironmentVariablesMock.mockResolvedValue([]);
    });

    it("ajoute l'action compilée, vérifie le read-back, puis restaure (PASSED_AND_RESTORED)", async () => {
        const beforeHash = sha256(live.clientdata);
        const result = await runCommand<Record<string, unknown>, IntegrationReport>(
            "integration.add",
            { flowId: FLOW_ID, ir: fixtureIR(), nodeId: "list_accounts", afterAction: "Compose" },
            { confirmedWrite: true },
        );
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data.status).toBe("PASSED_AND_RESTORED");
            expect(result.data.addedActionName).toBe("list_accounts");
            expect(result.data.addedBrick).toBe("dataverse.listRows");
            expect(result.data.nodeAdded).toBe(true);
            expect(result.data.restoreVerified).toBe(true);
        }
        // la connexion a été résolue et branchée
        expect(resolveConnectionMock).toHaveBeenCalledTimes(1);
        // retour à l'état initial bit à bit
        expect(sha256(live.clientdata)).toBe(beforeHash);
    });

    it("sans confirmation : WRITE_CONFIRMATION_REQUIRED, le contrôleur ne s'exécute pas (négatif)", async () => {
        const result = await runCommand("integration.add", {
            flowId: FLOW_ID, ir: fixtureIR(), nodeId: "list_accounts", afterAction: "Compose",
        });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("WRITE_CONFIRMATION_REQUIRED");
        }
        expect(getFlowMock).not.toHaveBeenCalled();
        expect(updateClientDataMock).not.toHaveBeenCalled();
    });

    it("sans nodeId : FLOW_NODE_ID_MISSING (négatif)", async () => {
        const result = await runCommand("integration.add", {
            flowId: FLOW_ID, ir: fixtureIR(), afterAction: "Compose",
        }, { confirmedWrite: true });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("FLOW_NODE_ID_MISSING");
        }
    });

    it("sans afterAction : INTEGRATION_ANCHOR_MISSING (négatif)", async () => {
        const result = await runCommand("integration.add", {
            flowId: FLOW_ID, ir: fixtureIR(), nodeId: "list_accounts",
        }, { confirmedWrite: true });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("INTEGRATION_ANCHOR_MISSING");
        }
    });

    it("sans ir : FLOW_IR_MISSING (négatif)", async () => {
        const result = await runCommand("integration.add", {
            flowId: FLOW_ID, nodeId: "list_accounts", afterAction: "Compose",
        }, { confirmedWrite: true });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("FLOW_IR_MISSING");
        }
    });

    it("nodeId absent de l'IR : INTEGRATION_NODE_NOT_FOUND (négatif)", async () => {
        const result = await runCommand("integration.add", {
            flowId: FLOW_ID, ir: fixtureIR(), nodeId: "inconnu", afterAction: "Compose",
        }, { confirmedWrite: true });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("INTEGRATION_NODE_NOT_FOUND");
        }
    });

    it("afterAction absent du flow live : INTEGRATION_ANCHOR_NOT_FOUND (négatif)", async () => {
        const result = await runCommand("integration.add", {
            flowId: FLOW_ID, ir: fixtureIR(), nodeId: "list_accounts", afterAction: "Action_Inexistante",
        }, { confirmedWrite: true });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("INTEGRATION_ANCHOR_NOT_FOUND");
        }
        expect(updateClientDataMock).not.toHaveBeenCalled();
    });

    it("integration.add est enregistré comme contrôleur réel (WRITE, plus catalogOnly)", () => {
        const descriptor = getCommandRegistry().list().find((command) => command.id === "integration.add");
        expect(descriptor).toBeDefined();
        expect(descriptor?.effect).toBe("WRITE");
        expect(descriptor?.help?.catalogOnly).toBe(false);
        expect(descriptor?.help?.input).toContain("nodeId");
    });
});
