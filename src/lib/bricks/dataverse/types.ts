export type DataverseValue = unknown;
export interface DataverseTableReference {
    logicalName: string;
}
export interface DataverseRowChangedTriggerConfig {
    table: string;
    message?: number | string;
    scope?: number | string;
    filteringAttributes?: string;
    runAs?: number | string;
}
export interface DataverseBusinessEventTriggerConfig {
    table: string;
    sdkMessage: string;
    catalog?: string;
    category?: string;
}
export interface DataverseGetRowConfig {
    table: string;
    rowId: DataverseValue;
}
export interface DataverseListRowsConfig {
    table: string;
    filter?: DataverseValue;
    select?: DataverseValue;
    expand?: DataverseValue;
    top?: DataverseValue;
    orderBy?: DataverseValue;
}
export interface DataverseCreateRowConfig {
    table: string;
    fields: Record<string, DataverseValue>;
}
export interface DataverseUpdateRowConfig {
    table: string;
    rowId: DataverseValue;
    fields: Record<string, DataverseValue>;
}