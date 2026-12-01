import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Isolation du magasin de snapshots pour les tests offline : OUTPUT_DIR doit
 * être posé AVANT l'évaluation de config (résolu à l'import), d'où ce module
 * d'effet importé en tête de fichier de test.
 */
export const snapshotTestOutputDir: string = mkdtempSync(
    join(tmpdir(), "operator-snapshots-test-"),
);
process.env.OUTPUT_DIR = snapshotTestOutputDir;
