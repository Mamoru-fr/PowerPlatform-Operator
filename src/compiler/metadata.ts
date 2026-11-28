import { createHash } from "node:crypto";
function uuidFromHex(hex: string) {
    const h = (hex + "0".repeat(32)).slice(0, 32).split("");
    h[12] = "4";
    h[16] = (["8", "9", "a", "b"][parseInt(h[16], 16) % 4]);
    return `${h.slice(0, 8).join("")}-${h.slice(8, 12).join("")}-${h.slice(12, 16).join("")}-${h.slice(16, 20).join("")}-${h.slice(20, 32).join("")}`;
}
export function operationMetadata(id: string) {
    return { operationMetadataId: uuidFromHex(createHash("sha256").update(id).digest("hex")) };
}