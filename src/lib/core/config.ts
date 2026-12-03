import { getRequiredEnvironmentValue } from "./environment.js";
import { getOutputDirectory } from "./output-directory.js";

export const config = {
    get baseUrl(): string {
        return getRequiredEnvironmentValue("DATAVERSE_URL").replace(/\/$/, "");
    },
    outputDir: getOutputDirectory()
};