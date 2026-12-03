import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import type { OperatorIR } from "../../lib/ir/model.js";

// Mock du repository : aucun appel réseau réel.
const createFlowMock = vi.hoisted(() => vi.fn());
const findFlowByNameMock = vi.hoisted(() => vi.fn());
const listConnectionReferencesMock = vi.hoisted(() => vi.fn());
vi.mock("../../lib/flows/repository.js", () => ({
    createFlow: (...args: unknown[]) => createFlowMock(...args),
    findFlowByName: (...args: unknown[]) => findFlowByNameMock(...args),
    listConnectionReferences: (...args: unknown[]) => listConnectionReferencesMock(...args),
}));

import { runCommand } from "../../application/run.js";
import { OperatorError } from "../../lib/core/errors.js";
import type { FlowCreateInput, FlowCreateOutput } from "../../application/controllers/flow-create.js";

function ir(name: string): OperatorIR {
    return {
        version: 1,
        kind: "workflow",
        metadata: { sourceId: "test", name },
        nodes: [
            { id: "trigger:manual", brick: "core.manualTrigger", label: "trigger:manual", support: "native", risk: "LOW", config: {} },
            { id: "actions/demo", brick: "core.compose", label: "actions/demo", support: "native", risk: "LOW", config: { value: "hello" } },
        ],
        edges: [{ from: "trigger:manual", to: "actions/demo", kind: "control", statuses: ["Fired"] }],
        warnings: [],
        risk: "LOW",
    };
}

const created = { workflowid: "new-flow-id", name: "Flow créé", statecode: 0, statuscode: 1 };

describe("contrôleur flow.create (CommandResult — la chaîne complète)", () => {
    beforeEach(() => {
        createFlowMock.mockReset();
        findFlowByNameMock.mockReset();
        listConnectionReferencesMock.mockReset();
        findFlowByNameMock.mockResolvedValue(created);
        listConnectionReferencesMock.mockResolvedValue([
            { connectionreferencelogicalname: "demo_sharedcommondataserviceforapps_12345", connectorid: "/providers/Microsoft.PowerApps/apis/shared_commondataserviceforapps", connectionid: "sample-connection" },
        ]);
        process.env.CONFIRM_WRITE = "YES";
    });

    afterEach(() => {
        delete process.env.CONFIRM_WRITE;
    });

    it("refuse sans CONFIRM_WRITE=YES : WRITE_CONFIRMATION_REQUIRED, zéro write", async () => {
        delete process.env.CONFIRM_WRITE;
        const result = await runCommand<FlowCreateInput, FlowCreateOutput>("flow.create", {
            name: "Flow créé",
            ir: ir("Flow créé"),
        });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("WRITE_CONFIRMATION_REQUIRED");
        }
        expect(createFlowMock).not.toHaveBeenCalled();
    });

    it("crée le flow brouillon avec le clientdata compilé et le vérifie par relecture", async () => {
        createFlowMock.mockResolvedValue(null);
        const withConnection = ir("Flow créé");
        withConnection.connections = { shared_commondataserviceforapps: "demo_sharedcommondataserviceforapps_12345" };
        const result = await runCommand<FlowCreateInput, FlowCreateOutput>("flow.create", {
            name: "Flow créé",
            ir: withConnection,
        }, { confirmedWrite: true });
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data.flowId).toBe("new-flow-id");
            expect(result.data.flowName).toBe("Flow créé");
            expect(result.data.statecode).toBe(0);
        }
        expect(createFlowMock).toHaveBeenCalledTimes(1);
        const [name, clientdata] = createFlowMock.mock.calls[0] as [string, string];
        expect(name).toBe("Flow créé");
        expect(typeof clientdata).toBe("string");
        expect(clientdata).toContain("definition");
    });

    it("remonte une erreur Dataverse cataloguée quand le POST refuse", async () => {
        createFlowMock.mockRejectedValue(new OperatorError("DATAVERSE_HTTP_400", "Dataverse 400: bad request"));
        const withConnection = ir("Flow créé");
        withConnection.connections = { shared_commondataserviceforapps: "demo_sharedcommondataserviceforapps_12345" };
        const result = await runCommand<FlowCreateInput, FlowCreateOutput>("flow.create", {
            name: "Flow créé",
            ir: withConnection,
        }, { confirmedWrite: true });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("DATAVERSE_HTTP_400");
            expect(result.suggestion).toBeTruthy();
        }
    });

    it("échoue en FLOW_CREATE_NOT_VERIFIED si le flow créé est introuvable en relecture", async () => {
        createFlowMock.mockResolvedValue(null);
        findFlowByNameMock.mockResolvedValue(null);
        const withConnection = ir("Flow créé");
        withConnection.connections = { shared_commondataserviceforapps: "demo_sharedcommondataserviceforapps_12345" };
        const result = await runCommand<FlowCreateInput, FlowCreateOutput>("flow.create", {
            name: "Flow créé",
            ir: withConnection,
        }, { confirmedWrite: true });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("FLOW_CREATE_NOT_VERIFIED");
        }
    });

    it("refuse un connecteur sans connexion déclarée en listant les références disponibles", async () => {
        // La leçon C1 : un flow créé sans connexion arrive débranché —
        // le contrôleur refuse et propose ce que l'environnement a.
        listConnectionReferencesMock.mockResolvedValue([
            { connectionreferencelogicalname: "demo_sharedsharepointonline_12345", connectorid: "/providers/Microsoft.PowerApps/apis/shared_sharepointonline", connectionid: "x" },
        ]);
        const connectorIr = ir("Flow créé");
        connectorIr.nodes = [
            ...connectorIr.nodes,
            { id: "actions/create_row", brick: "dataverse.createRow", label: "actions/create_row", support: "native", risk: "HIGH", config: { table: "demo_demande", fields: { demo_name: "x" } } },
        ];
        connectorIr.edges = [...connectorIr.edges, { from: "trigger:manual", to: "actions/create_row", kind: "control", statuses: ["Fired"] }];
        const result = await runCommand<FlowCreateInput, FlowCreateOutput>("flow.create", {
            name: "Flow créé",
            ir: connectorIr, // dataverse.createRow, aucune connexion déclarée
        }, { confirmedWrite: true });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("CONNECTION_REFERENCE_MISSING");
            expect(JSON.stringify(result.details)).toContain("demo_sharedsharepointonline_12345");
            expect(result.suggestion).toContain("connection:list");
        }
        expect(createFlowMock).not.toHaveBeenCalled();
    });

    it("rejette un IR non compilable avec le code de validation, sans toucher à Dataverse", async () => {
        const broken = ir("Flow créé");
        broken.nodes = []; // pas de trigger : TRIGGER_COUNT attendu
        const result = await runCommand<FlowCreateInput, FlowCreateOutput>("flow.create", {
            name: "Flow créé",
            ir: broken,
        }, { confirmedWrite: true });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("TRIGGER_COUNT");
        }
        expect(createFlowMock).not.toHaveBeenCalled();
    });
});
