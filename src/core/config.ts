import { resolve } from "node:path";
export const config = {
    baseUrl: (process.env.DATAVERSE_URL ?? "https://fr037-agl-ascensparis-dev.crm4.dynamics.com").replace(/\/$/, ""),
    outputDir: resolve(process.env.OUTPUT_DIR ?? "./output")
};