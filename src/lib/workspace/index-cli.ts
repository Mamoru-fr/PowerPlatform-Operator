import { config } from "../core/config.js";
import { buildSolutionIndex } from "./indexer.js";
console.log(`Environment: ${config.baseUrl}`);
buildSolutionIndex().then(({ outputPath, index }) => {
    console.log(`Workspace index: ${outputPath}`);
    console.log(JSON.stringify({ ...index.summary, errors: index.errors.length }, null, 2));
}).catch(error => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
});