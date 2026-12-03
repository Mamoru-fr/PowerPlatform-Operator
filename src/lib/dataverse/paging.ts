import { dv, type DvCallOptions, type DvResult } from "./client.js";
type Page<T> = {
    value: T[];
    "@odata.nextLink"?: string;
};
function relative(link: string): string {
    const marker = "/api/data/v9.2/";
    const index = link.indexOf(marker);
    if (index < 0) {
        throw new Error("Unexpected Dataverse nextLink.");
    }
    return link.slice(index + marker.length);
}
export async function allPages<T>(
    path: string,
    maxItems?: number,
    options?: DvCallOptions,
): Promise<T[]> {
    if (maxItems !== undefined && (!Number.isSafeInteger(maxItems) || maxItems < 1)) {
        throw new Error("maxItems must be a positive safe integer.");
    }
    const results: T[] = [];
    let next: string | undefined = path;
    while (next) {
        if (maxItems !== undefined && results.length >= maxItems) {
            break;
        }
        const requestPath: string = next.startsWith("http")
            ? relative(next)
            : next;
        /*
         * Explicit annotation avoids TS7022 on generic
         * recursive pagination inference.
         */
        const page: DvResult<Page<T>> = options === undefined
            ? await dv<Page<T>>(requestPath)
            : await dv<Page<T>>(requestPath, {}, options);
        const values = page.body.value ?? [];
        results.push(...(maxItems === undefined ? values : values.slice(0, maxItems - results.length)));
        const nextLink: string | undefined = page.body["@odata.nextLink"];
        next = nextLink;
    }
    return results;
}