import { config } from "../core/config.js";
import { getOptionalEnvironmentValue, getRequiredEnvironmentValue } from "../core/environment.js";
import { listEnvironmentVariables, resolveEnvironmentVariable } from "./repository.js";
import { partiallyMask, redactSensitiveString } from "../security/redaction.js";

function displayValue(value: string): string {
    if (!value) {
        return "****";
    }
    if (/^https?:\/\//i.test(value)) {
        return redactSensitiveString(value);
    }
    return partiallyMask(value);
}
const command = process.argv[2] ?? "list";
console.log(`Environment: ${config.baseUrl}`);
if (command === "list") {
    const filter = getOptionalEnvironmentValue("ENVIRONMENT_VARIABLE_FILTER")?.toLowerCase();
    listEnvironmentVariables().then((items) => {
        const rows = filter ? items.filter((item) => `${item.schemaName} ${item.displayName}`.toLowerCase().includes(filter)) : items;
        console.table(rows.map((item) => ({
            SchemaName: item.schemaName,
            DisplayName: item.displayName,
            CurrentValue: displayValue(item.currentValue),
            DefaultValue: displayValue(item.defaultValue),
            EffectiveValue: displayValue(item.effectiveValue),
        })));
    }).catch((error) => { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; });
}
else if (command === "resolve") {
    resolveEnvironmentVariable(getRequiredEnvironmentValue("ENVIRONMENT_VARIABLE_SCHEMA_NAME"))
        .then((item) => {
            const reveal = getOptionalEnvironmentValue("REVEAL_ENVIRONMENT_VARIABLE_VALUE") === "YES";
            console.log(JSON.stringify(reveal ? item : {
                ...item,
                currentValue: displayValue(item.currentValue),
                defaultValue: displayValue(item.defaultValue),
                effectiveValue: displayValue(item.effectiveValue),
            }, null, 2));
        })
        .catch((error) => { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; });
}
else {
    console.error(`Unknown environment-variable command '${command}'. Expected list or resolve.`);
    process.exitCode = 1;
}