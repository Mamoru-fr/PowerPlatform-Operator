import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Isolation disque pour les tests offline des contrôleurs WRITE : OUTPUT_DIR
 * doit être posé AVANT l'évaluation de config (résolu à l'import), d'où ce
 * module d'effet importé en tête de fichier de test. Les artefacts de
 * récupération du push (undo.json, original-clientdata.json) y vivent.
 */
export const writeTestOutputDir: string = mkdtempSync(
    join(tmpdir(), "operator-write-test-"),
);
process.env.OUTPUT_DIR = writeTestOutputDir;
