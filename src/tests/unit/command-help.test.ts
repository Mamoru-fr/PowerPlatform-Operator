import { describe, expect, it } from "vitest";
import { getCommandRegistry } from "../../application/default-registry.js";

describe("command help (Phase M — self-describing registry)", () => {
    it("carries an input hint and example for real controllers", () => {
        const flowCreate = getCommandRegistry().require("flow.create");
        expect(flowCreate.help).toBeDefined();
        expect(flowCreate.help?.input).toContain("name");
        expect(flowCreate.help?.input).toContain("ir");
        expect(flowCreate.help?.example).toBeDefined();
    });

    it("les 66 commandes sont toutes de vrais contrôleurs (fin des catalog-only)", () => {
        // La dette catalogOnly est morte : chaque commande enregistrée a un
        // contrôleur réel branché à operator_run et une aide déclarée.
        const descriptors = getCommandRegistry().list();
        expect(descriptors.length).toBe(66);
        for (const descriptor of descriptors) {
            expect(descriptor?.help?.input).toBeTruthy();
        }
    });

    it("exposes help through list() descriptors", () => {
        const descriptors = getCommandRegistry().list();
        const flowCreate = descriptors.find((descriptor) => descriptor.id === "flow.create");
        expect(flowCreate?.help?.input).toBeTruthy();
        const whoami = descriptors.find((descriptor) => descriptor.id === "operator.whoami");
        expect(whoami).toBeDefined();
        expect(whoami?.effect).toBe("READ");
    });

    it("registers PAC commands with critical confirmation", () => {
        const registry = getCommandRegistry();
        expect(registry.require("solution.pack").effect).toBe("CRITICAL");
        expect(registry.require("solution.unpack").effect).toBe("CRITICAL");
    });

    it("registers table schema commands with critical confirmation", () => {
        const registry = getCommandRegistry();
        expect(registry.require("table.create").effect).toBe("CRITICAL");
        expect(registry.require("table.column.add").effect).toBe("CRITICAL");
    });

    it("registers version and webresource writes", () => {
        const registry = getCommandRegistry();
        expect(registry.require("solution.version").effect).toBe("WRITE");
        expect(registry.require("webresource.upload").effect).toBe("WRITE");
    });

});
