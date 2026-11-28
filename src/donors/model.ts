export type DonorSourceMode = "DIRECTORY" | "SOLUTION";
export interface DonorOperationSample {
    source: string;
    flowId?: string;
    flowName?: string;
    path: string;
    type: string;
    connector: string;
    operationId: string;
    parameterKeys: string[];
}
export interface DonorOperationGroup {
    key: string;
    connector: string;
    operationId: string;
    type: string;
    count: number;
    parameterKeys: string[];
    samples: DonorOperationSample[];
    representativeFile?: string;
}
export interface DonorScanError {
    source: string;
    message: string;
}