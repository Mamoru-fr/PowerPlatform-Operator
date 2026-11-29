import { defineConfig } from "vitest/config";

export default defineConfig({
    test: {
        include: ["src/tests/unit/**/*.test.ts"],
        environment: "node",
        strict: true,
        // Fast unit layer: no fixtures, no network, no live credentials.
        testTimeout: 10_000,
    },
});
