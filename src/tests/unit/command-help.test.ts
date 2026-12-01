import { describe, expect, it } from "vitest";
import { getCommandRegistry } from "../../application/default-registry.js";

describe("command help (Phase M — self-describing registry)", () => {
    it("carries an input hint and example for real controllers", () => {
        const flowCreate = getCommandRegistry().require("flow.create");
        expect(flowCreate.help).toBeDefined();
        expect(flowCreate.help?.input).toContain("name");
        expect(flowCreate.help?.input).toContain("ir");
        expect(flowCreate.help?.example).toBeDefined();
        // le contrat public (list()) normalise catalogOnly en booléen strict
        const descriptor = getCommandRegistry().list().find((entry) => entry.id === "flow.create");
        expect(descriptor?.help?.catalogOnly).toBe(false);
    });

    it("plus AUCUNE commande n'est catalog-only (fin de la dette)", () => {
        // Les 37 commandes ont désormais un contrôleur réel : aucun témoin
        // catalogOnly ne reste — c'est la vraie fin de la dette.
        const descriptors = getCommandRegistry().list();
        expect(descriptors.length).toBe(37);
        for (const descriptor of descriptors) {
            expect(descriptor?.help?.catalogOnly ?? false).toBe(false);
            expect(descriptor?.help?.input).toBeTruthy();
        }
    });

    it("exposes help through list() descriptors", () => {
        const descriptors = getCommandRegistry().list();
        const flowCreate = descriptors.find((descriptor) => descriptor.id === "flow.create");
        expect(flowCreate?.help?.catalogOnly).toBe(false);
        const whoami = descriptors.find((descriptor) => descriptor.id === "operator.whoami");
        expect(whoami).toBeDefined();
        expect(whoami?.effect).toBe("READ");
        expect(whoami?.help?.catalogOnly).toBe(false);
    });
});
