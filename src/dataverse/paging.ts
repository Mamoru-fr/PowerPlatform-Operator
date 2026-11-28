import { dv, type DvResult, } from "./client.js";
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
export async function allPages<T>(path: string): Promise<T[]> {
    const results: T[] = [];
    let next: string | undefined = path;
    while (next) {
        const requestPath: string = next.startsWith("http")
            ? relative(next)
            : next;
        /*
         * Explicit annotation avoids TS7022 on generic
         * recursive pagination inference.
         */
        const page: DvResult<Page<T>> = await dv<Page<T>>(requestPath);
        results.push(...(page.body.value ?? []));
        const nextLink: string | undefined = page.body["@odata.nextLink"];
        next = nextLink;
    }
    return results;
}