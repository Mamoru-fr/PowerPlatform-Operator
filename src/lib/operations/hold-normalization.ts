import { importFlowToIR } from "../ir/importer.js";
import type { OperatorIR } from "../ir/model.js";
import { compareSemanticIR } from "../compiler/roundtrip.js";
export function isSafeMicrosoftNormalization(expected: OperatorIR, currentClientdata: string, flowId: string, flowName: string) {
    const current = importFlowToIR(flowId, flowName, currentClientdata);
    return compareSemanticIR(expected, current);
}