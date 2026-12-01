import { runCompilerMatrix } from "./runner.js";

runCompilerMatrix().then(({ directory, report, text }) => {
    console.log(text);
    console.log(`Matrix report: ${directory}`);
    if (report.failed > 0) {
        process.exitCode = 1;
    }
}).catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
});