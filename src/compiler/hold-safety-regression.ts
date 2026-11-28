import { decideHoldHash, observeClientdata, rawClientdataDiffPaths } from "./hold-guard.js";

const held = JSON.stringify({ properties: { definition: { actions: { a: { type: "Compose" } } } } });
const changed = JSON.stringify({ properties: { definition: { actions: { a: { type: "Compose", inputs: "changed" } } } } });
const expectedHash = observeClientdata(held, 'W/"1"').hash;

const exact = decideHoldHash(expectedHash, observeClientdata(held, 'W/"2"'));
if (!exact.safe || exact.stabilized) {
    throw new Error("Exact HOLD hash must restore immediately.");
}

const transient = decideHoldHash(
    expectedHash,
    observeClientdata(changed, 'W/"2"'),
    observeClientdata(held, 'W/"3"'),
);
if (!transient.safe || !transient.stabilized) {
    throw new Error("A second read returning to the held hash must be accepted.");
}

const external = decideHoldHash(
    expectedHash,
    observeClientdata(changed, 'W/"2"'),
    observeClientdata(changed, 'W/"3"'),
);
if (external.safe) {
    throw new Error("Persistent HOLD target changes must be rejected.");
}

const paths = rawClientdataDiffPaths(held, changed);
if (!paths.includes("properties.definition.actions.a.inputs")) {
    throw new Error(`Expected raw diff path was not reported: ${JSON.stringify(paths)}.`);
}

console.log("PASS: HOLD exact hash, transient re-read and external-change guard");