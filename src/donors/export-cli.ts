import { exportDonorBundle } from "./exporter.js";

exportDonorBundle()
    .then(({ outputFile, exported }) => {
        console.log(`Exported donor groups: ${exported}`);
        console.log(`Donor bundle: ${outputFile}`);
    })
    .catch((error) => {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
    });