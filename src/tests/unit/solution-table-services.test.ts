import { beforeEach, describe, expect, it, vi } from "vitest";

const allPagesMock = vi.hoisted(() => vi.fn());
const dvMock = vi.hoisted(() => vi.fn());

vi.mock("../../lib/dataverse/paging.js", () => ({
    allPages: (...args: unknown[]) => allPagesMock(...args),
}));
vi.mock("../../lib/dataverse/client.js", () => ({
    dv: (...args: unknown[]) => dvMock(...args),
}));

import {
    inspectTable,
    listSolutionComponents,
    listSolutionTables,
} from "../../lib/resources.js";

const SOLUTION_ID = "bd51be4f-9c2a-4e8a-bf5f-7a1d2e3f4a5b";
const TABLE_METADATA_ID = "f1b1b832-cc2e-42d2-8e33-05a6eabc1234";
const OPTION_SET_ID = "d1b1b832-cc2e-42d2-8e33-05a6eabc1234";

describe("solution component and table read services", () => {
    beforeEach(() => {
        allPagesMock.mockReset();
        dvMock.mockReset();
    });

    it("lists solution components with metadata-backed names and applies type/name filters", async () => {
        allPagesMock.mockImplementation(async (path: string) => {
            if (path.startsWith("solutioncomponents")) {
                return [
                    { objectid: "c1b1b832-cc2e-42d2-8e33-05a6eabc1234", componenttype: 10338 },
                    { objectid: "e1b1b832-cc2e-42d2-8e33-05a6eabc1234", componenttype: 10341 },
                ];
            }
            if (path.startsWith("EntityDefinitions")) {
                return [{
                    ObjectTypeCode: 10338,
                    LogicalName: "appaction",
                    EntitySetName: "appactions",
                    PrimaryIdAttribute: "appactionid",
                    PrimaryNameAttribute: "name",
                    DisplayName: { UserLocalizedLabel: { Label: "App Action" } },
                    IsCustomEntity: true,
                }];
            }
            if (path.startsWith("appactions")) {
                return [{ appactionid: "c1b1b832-cc2e-42d2-8e33-05a6eabc1234", name: "Approve request" }];
            }
            return [];
        });
        dvMock.mockResolvedValue({ body: { Options: [] } });

        const components = await listSolutionComponents(SOLUTION_ID, {
            componentType: 10338,
            nameContains: "APPROVE",
        });

        expect(components).toEqual([{
            type: 10338,
            label: "App Action",
            id: "c1b1b832-cc2e-42d2-8e33-05a6eabc1234",
            name: "Approve request",
            isCustom: null,
        }]);
        expect(allPagesMock.mock.calls.some(([path]) =>
            decodeURIComponent(String(path)).includes(`_solutionid_value eq ${SOLUTION_ID} and componenttype eq 10338`),
        )).toBe(true);
    });

    it("resolves and filters the name of a view when only its known component type is requested", async () => {
        const viewId = "c1b1b832-cc2e-42d2-8e33-05a6eabc1234";
        allPagesMock.mockImplementation(async (path: string) => {
            if (path.startsWith("solutioncomponents")) {
                return [{ objectid: viewId, componenttype: 26 }];
            }
            if (path.startsWith("savedqueries?")) {
                return [{ savedqueryid: viewId, name: "Open requests" }];
            }
            throw new Error(`unexpected Dataverse request: ${path}`);
        });

        const components = await listSolutionComponents(SOLUTION_ID, {
            componentType: 26,
            nameContains: "OPEN",
        });

        expect(components).toEqual([expect.objectContaining({ id: viewId, name: "Open requests" })]);
        expect(allPagesMock).toHaveBeenCalledWith(
            expect.stringContaining("savedqueries?$select=savedqueryid,name"),
        );
    });

    it("uses the historical component mapping even when an entity type code collides", async () => {
        const viewId = "c1b1b832-cc2e-42d2-8e33-05a6eabc1234";
        const modernId = "e1b1b832-cc2e-42d2-8e33-05a6eabc1234";
        allPagesMock.mockImplementation(async (path: string) => {
            if (path.startsWith("solutioncomponents")) {
                return [{ objectid: viewId, componenttype: 26 }, { objectid: modernId, componenttype: 10338 }];
            }
            if (path.startsWith("EntityDefinitions?")) {
                return [
                    { ObjectTypeCode: 26, EntitySetName: "unrelated", PrimaryIdAttribute: "unrelatedid", PrimaryNameAttribute: "name" },
                    { ObjectTypeCode: 10338, LogicalName: "appaction", EntitySetName: "appactions", PrimaryIdAttribute: "appactionid", PrimaryNameAttribute: "name" },
                ];
            }
            if (path.startsWith("savedqueries?")) {
                return [{ savedqueryid: viewId, name: "Open requests" }];
            }
            if (path.startsWith("appactions?")) {
                return [{ appactionid: modernId, name: "Approve" }];
            }
            throw new Error(`unexpected Dataverse request: ${path}`);
        });
        dvMock.mockResolvedValue({ body: { Options: [] } });

        const components = await listSolutionComponents(SOLUTION_ID);

        expect(components).toEqual(expect.arrayContaining([
            expect.objectContaining({ id: viewId, name: "Open requests" }),
            expect.objectContaining({ id: modernId, name: "Approve" }),
        ]));
    });

    it("resolves global option sets by metadata id instead of filtering their collection", async () => {
        allPagesMock.mockImplementation(async (path: string) => {
            if (path.startsWith("solutioncomponents")) {
                return [{ objectid: OPTION_SET_ID, componenttype: 9 }];
            }
            return [];
        });
        dvMock.mockImplementation(async (path: string) => {
            if (path === `GlobalOptionSetDefinitions(${OPTION_SET_ID})?$Select=MetadataId,Name`) {
                return { body: { MetadataId: OPTION_SET_ID, Name: "demo_status" } };
            }
            throw new Error(`unexpected Dataverse request: ${path}`);
        });

        const components = await listSolutionComponents(SOLUTION_ID);

        expect(components).toEqual([{
            type: 9,
            label: "Option Set",
            id: OPTION_SET_ID,
            name: "demo_status",
            isCustom: null,
        }]);
        expect(dvMock).toHaveBeenCalledWith(
            `GlobalOptionSetDefinitions(${OPTION_SET_ID})?$Select=MetadataId,Name`,
        );
        expect(allPagesMock.mock.calls.some(([path]) =>
            String(path).startsWith("GlobalOptionSetDefinitions"),
        )).toBe(false);
    });

    it("lists custom and standard solution tables without dropping either", async () => {
        allPagesMock.mockImplementation(async (path: string) => {
            if (path.startsWith("solutioncomponents")) {
                return [
                    { objectid: TABLE_METADATA_ID, componenttype: 1 },
                    { objectid: OPTION_SET_ID, componenttype: 1 },
                ];
            }
            if (path.startsWith("EntityDefinitions")) {
                return [
                    {
                        MetadataId: TABLE_METADATA_ID,
                        LogicalName: "demo_request",
                        DisplayName: { UserLocalizedLabel: { Label: "Request" } },
                        IsCustomEntity: true,
                        OwnershipType: "UserOwned",
                    },
                    {
                        MetadataId: OPTION_SET_ID,
                        LogicalName: "systemuser",
                        DisplayName: { UserLocalizedLabel: { Label: "User" } },
                        IsCustomEntity: false,
                        OwnershipType: "UserOwned",
                    },
                ];
            }
            return [];
        });

        const tables = await listSolutionTables(SOLUTION_ID);

        expect(tables).toEqual([
            {
                logicalName: "demo_request",
                displayName: "Request",
                isCustom: true,
                ownership: "UserOwned",
                metadataId: TABLE_METADATA_ID,
            },
            {
                logicalName: "systemuser",
                displayName: "User",
                isCustom: false,
                ownership: "UserOwned",
                metadataId: OPTION_SET_ID,
            },
        ]);
        expect(decodeURIComponent(String(allPagesMock.mock.calls[0]?.[0]))).toContain("componenttype eq 1");
    });

    it("inspects common attributes, lookup targets, and local and global choice metadata", async () => {
        const lookupId = "e1b1b832-cc2e-42d2-8e33-05a6eabc1234";
        const booleanId = "a1b1b832-cc2e-42d2-8e33-05a6eabc1234";
        const globalChoice = {
            MetadataId: OPTION_SET_ID,
            Name: "demo_status",
            IsGlobal: true,
            Options: [{ Value: 1 }],
        };
        const localChoice = {
            Name: "demo_enabled",
            IsGlobal: false,
            TrueOption: { Value: 1 },
            FalseOption: { Value: 0 },
        };
        allPagesMock.mockImplementation(async (path: string) => {
            if (path.startsWith("EntityDefinitions?")) {
                return [{
                    MetadataId: TABLE_METADATA_ID,
                    LogicalName: "demo_request",
                    SchemaName: "demo_Request",
                    DisplayName: { UserLocalizedLabel: { Label: "Request" } },
                    IsCustomEntity: true,
                    OwnershipType: "UserOwned",
                    EntitySetName: "demo_requests",
                    PrimaryIdAttribute: "demo_requestid",
                    PrimaryNameAttribute: "demo_name",
                }];
            }
            if (path.includes("/Attributes/Microsoft.Dynamics.CRM.LookupAttributeMetadata")) {
                return [{ MetadataId: lookupId, Targets: ["account", "contact"] }];
            }
            if (path.includes("/Attributes/Microsoft.Dynamics.CRM.PicklistAttributeMetadata")) {
                return [{ MetadataId: OPTION_SET_ID, OptionSet: null, GlobalOptionSet: globalChoice }];
            }
            if (path.includes("/Attributes/Microsoft.Dynamics.CRM.BooleanAttributeMetadata")) {
                return [{ MetadataId: booleanId, OptionSet: localChoice, GlobalOptionSet: null }];
            }
            if (path.includes("/Attributes/Microsoft.Dynamics.CRM.")) {
                return [];
            }
            if (path.includes("/Attributes")) {
                if (path.includes("Targets") || path.includes("OptionSet")) {
                    throw new Error("Dataverse 400: derived property on AttributeMetadata");
                }
                return [
                    { MetadataId: OPTION_SET_ID, LogicalName: "demo_status", AttributeType: "Picklist" },
                    { MetadataId: booleanId, LogicalName: "demo_enabled", AttributeType: "Boolean" },
                    { MetadataId: lookupId, LogicalName: "demo_customer", AttributeType: "Lookup" },
                ];
            }
            if (path.includes("/Keys")) {
                return [{ SchemaName: "AK_demo_request", KeyAttributes: ["demo_reference"] }];
            }
            if (path.includes("/ManyToOneRelationships")) {
                return [{ SchemaName: "demo_request_demo_site", ReferencingAttribute: "demo_siteid" }];
            }
            if (path.includes("/OneToManyRelationships")) {
                return [{ SchemaName: "demo_request_demo_documentslist", ReferencingEntity: "demo_documentslist" }];
            }
            return [];
        });

        const inspected = await inspectTable("demo_request");

        expect(inspected.table).toMatchObject({
            logicalName: "demo_request",
            displayName: "Request",
            isCustom: true,
            metadataId: TABLE_METADATA_ID,
            entitySetName: "demo_requests",
        });
        expect(inspected.attributes).toHaveLength(3);
        expect(inspected.attributes).toEqual(expect.arrayContaining([
            expect.objectContaining({ LogicalName: "demo_status", GlobalOptionSet: globalChoice }),
            expect.objectContaining({ LogicalName: "demo_enabled", OptionSet: localChoice }),
            expect.objectContaining({ LogicalName: "demo_customer", Targets: ["account", "contact"] }),
        ]));
        expect(inspected.keys).toHaveLength(1);
        expect(inspected.manyToOneRelationships).toHaveLength(1);
        expect(inspected.oneToManyRelationships).toHaveLength(1);
        expect(inspected.optionSets).toEqual(expect.arrayContaining([globalChoice, localChoice]));
        expect(inspected.optionSets).toHaveLength(2);
        for (const type of ["Picklist", "MultiSelectPicklist", "State", "Status", "Boolean", "EntityName"]) {
            expect(allPagesMock).toHaveBeenCalledWith(
                `EntityDefinitions(${TABLE_METADATA_ID})/Attributes/Microsoft.Dynamics.CRM.${type}AttributeMetadata?$expand=OptionSet,GlobalOptionSet`,
            );
        }
    });

    it("includes type-specific text and decimal constraints in inspected attributes", async () => {
        const textId = "e1b1b832-cc2e-42d2-8e33-05a6eabc1234";
        const decimalId = "a1b1b832-cc2e-42d2-8e33-05a6eabc1234";
        allPagesMock.mockImplementation(async (path: string) => {
            if (path.startsWith("EntityDefinitions?")) {
                return [{ MetadataId: TABLE_METADATA_ID, LogicalName: "account" }];
            }
            if (path.includes("/Attributes/Microsoft.Dynamics.CRM.StringAttributeMetadata")) {
                return [{ MetadataId: textId, MaxLength: 100, Format: "Text" }];
            }
            if (path.includes("/Attributes/Microsoft.Dynamics.CRM.DecimalAttributeMetadata")) {
                return [{ MetadataId: decimalId, Precision: 3, MinValue: 0, MaxValue: 100 }];
            }
            if (path.includes("/Attributes/Microsoft.Dynamics.CRM.")) {
                return [];
            }
            if (path.includes("/Attributes")) {
                return [
                    { MetadataId: textId, LogicalName: "name", "@odata.type": "#Microsoft.Dynamics.CRM.StringAttributeMetadata" },
                    { MetadataId: decimalId, LogicalName: "amount", "@odata.type": "#Microsoft.Dynamics.CRM.DecimalAttributeMetadata" },
                ];
            }
            return [];
        });

        const result = await inspectTable("account");

        expect(result.attributes).toEqual(expect.arrayContaining([
            expect.objectContaining({ LogicalName: "name", MaxLength: 100, Format: "Text" }),
            expect.objectContaining({ LogicalName: "amount", Precision: 3, MinValue: 0, MaxValue: 100 }),
        ]));
    });

    it("rejects malformed logical names before making a Dataverse request", async () => {
        await expect(inspectTable("demo_request')/Attributes")).rejects.toThrow("Invalid table logical name");
        expect(allPagesMock).not.toHaveBeenCalled();
        expect(dvMock).not.toHaveBeenCalled();
    });

    it("rejects invalid metadata type names without requesting them", async () => {
        allPagesMock.mockImplementation(async (path: string) => {
            if (path.startsWith("EntityDefinitions?")) {
                return [{ MetadataId: TABLE_METADATA_ID, LogicalName: "account" }];
            }
            if (path.endsWith("/Attributes")) {
                return [{ MetadataId: OPTION_SET_ID, "@odata.type": "#Microsoft.Dynamics.CRM.Invalid/Attributes" }];
            }
            return [];
        });

        await expect(inspectTable("account")).rejects.toThrow("invalid attribute metadata type");
        expect(allPagesMock.mock.calls.some(([path]) => String(path).includes("Invalid/Attributes"))).toBe(false);
    });

    it("reports an explicit not-found error when table metadata is absent", async () => {
        allPagesMock.mockResolvedValue([]);

        await expect(inspectTable("missing_table")).rejects.toMatchObject({
            code: "DATAVERSE_NOT_FOUND",
        });
        expect(allPagesMock).toHaveBeenCalledTimes(1);
    });

    it("returns no rows for an unsupported component type and rejects an invalid filter", async () => {
        await expect(listSolutionComponents(SOLUTION_ID, { componentType: -1 }))
            .rejects.toThrow("componentType must be a non-negative integer");
        expect(allPagesMock).not.toHaveBeenCalled();
    });
});
