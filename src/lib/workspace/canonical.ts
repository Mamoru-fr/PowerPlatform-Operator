import { allPages } from "../dataverse/paging.js";
type EntityDefinition = {
    MetadataId: string;
    LogicalName: string;
    EntitySetName?: string;
};
export type CanonicalTable = {
    canonicalId: string;
    logicalName: string;
    entitySetName?: string;
    aliases: string[];
};
export async function loadTableCatalog() {
    const rows = await allPages<EntityDefinition>("EntityDefinitions?$select=MetadataId,LogicalName,EntitySetName");
    const byAlias = new Map<string, CanonicalTable>();
    for (const row of rows) {
        const item = { canonicalId: `dataverse.table:${row.MetadataId.toLowerCase()}`, logicalName: row.LogicalName, entitySetName: row.EntitySetName, aliases: [row.LogicalName, ...(row.EntitySetName ? [row.EntitySetName] : [])] };
        for (const alias of item.aliases)
            byAlias.set(alias.toLowerCase(), item);
    }
    return byAlias;
}