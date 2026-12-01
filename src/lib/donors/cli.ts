import { scanDonors } from "./scanner.js";

scanDonors().then(({ output, report, text }) => {
    console.log(text);
    console.log(`Donor report: ${output}`);
    if (report.errorCount > 0) {
        console.warn(`Donor scan completed with ${report.errorCount} error(s). See report.json.`);
    }
}).catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
});