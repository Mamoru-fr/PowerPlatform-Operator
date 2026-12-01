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

    it("flags catalog-only commands honestly (the README never lies)", () => {
        // flow.list est un contrôleur réel (catalog completion batch 2) ;
        // le témoignage catalogOnly se lit sur un stub restant (tranche WRITE).
        const flowApply = getCommandRegistry().require("flow.apply");
        expect(flowApply.help?.catalogOnly).toBe(true);
        expect(flowApply.help?.input).toContain("CLI");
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
