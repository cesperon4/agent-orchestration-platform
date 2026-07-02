import { z } from "zod";
import type {
  Connector,
  ConnectorContext,
  ToolDefinition,
} from "@agent-platform/connector-sdk";

export const acwdLookupPreviewSchema = z.object({
  accountNo: z.string(),
  locationNo: z.string(),
  streetLine1: z.string(),
  streetLine2: z.string().nullable(),
  city: z.string(),
  state: z.string(),
  postalCode: z.string(),
  acwdImportedAt: z.coerce.date(),
  category: z.enum([
    "singleFamilyHome",
    "residential",
    "multiFamilyComplex",
    "commercial",
    "landscape",
    "other",
  ]),
  acwdAccountClass: z.string().nullable(),
  acwdLocationClass: z.string().nullable(),
});

const lookupAcwdAccountInput = z.object({
  accountNo: z.string().min(1),
  postalCode: z.string().min(1),
});
const listProgramsInput = z.object({
  limit: z.number().int().positive().max(100).optional(),
  view: z.enum(["full", "name"]).optional(),
});
type LookupAcwdAccountInput = z.infer<typeof lookupAcwdAccountInput>;
type ListProgramsInput = z.infer<typeof listProgramsInput>;

export type AcwdLookupPreview = z.infer<typeof acwdLookupPreviewSchema>;

export const acwdProgramSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
});

export const acwdProgramsListSchema = z.object({
  view: z.enum(["full", "name"]),
  data: z.array(acwdProgramSummarySchema),
  pagination: z.object({
    limit: z.number().int(),
    nextCursor: z.string().nullable(),
    hasMore: z.boolean(),
  }),
});

export type AcwdProgramsList = z.infer<typeof acwdProgramsListSchema>;

export const programResponseSchema = z.object({
  id: z.string().cuid(),
  name: z.string(),
  description: z.string().nullable(),
  defaultUnitWaterSavings: z.string(),
  defaultUnitCost: z.string(),
  budget: z.string(),
  defaultUnit: z.string(),
  singleFamilyHome: z.boolean(),
  multiFamilyComplex: z.boolean(),
  residential: z.boolean(),
  commercial: z.boolean(),
  programStart: z.coerce.date(),
  programEnd: z.coerce.date(),
  userId: z.string().cuid(),
  grantFunding: z.number().finite(),
  thirdParty: z.boolean(),
  deletedAt: z.coerce.date().nullable(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
});

export type ProgramResponse = z.infer<typeof programResponseSchema>;

export const programStatusResponseSchema = z.object({
  id: z.string().cuid(),
  programId: z.string().cuid(),
  sortOrder: z.number().int().finite(),
  adminStepNumber: z.string(),
  customerStepNumber: z.string(),
  name: z.string(),
  customerName: z.string().nullable(),
  description: z.string().nullable(),
  milestone: z.boolean(),
  daysBeforeAlert: z.number().int().finite().nullable(),
  deletedAt: z.coerce.date().nullable(),
  updatedAt: z.coerce.date(),
  createdAt: z.coerce.date(),
});
export const listProgramStatusesResponseSchema = z.object({
  data: z.array(programStatusResponseSchema),
});
export type ListProgramStatusesResponse = z.infer<
  typeof listProgramStatusesResponseSchema
>;
export const programIdInput = z.object({
  id: z.string().cuid(),
});

export type ProgramIdInput = z.infer<typeof programIdInput>;

export type AcwdConnectorOptions = {
  baseUrl: string;
  fetchImpl?: typeof fetch;
};

export class AcwdConnector implements Connector {
  readonly name = "acwd";
  readonly displayName = "ACWD API";

  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: AcwdConnectorOptions) {
    this.baseUrl = options.baseUrl.replace(/\/$/, "");
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  getTools(): ToolDefinition[] {
    return [
      {
        name: "lookup_acwd_account",
        description:
          "Look up an ACWD water account by account number and postal/zip code." +
          "Use when the user asks to find, verify, or check an account.",
        inputSchema: lookupAcwdAccountInput,
        readOnly: true,
        handler: async (
          input: LookupAcwdAccountInput,
          ctx: ConnectorContext,
        ): Promise<AcwdLookupPreview> => {
          return this.lookupAccount(input.accountNo, input.postalCode, ctx);
        },
      },
      {
        name: "list_programs", //allow pagination?
        description:
          "List available ACWD rebate programs. Always call this first when the user mentions a program by name so you can resolve the program id.",
        inputSchema: listProgramsInput,
        readOnly: true,
        handler: async (
          input: ListProgramsInput,
          ctx: ConnectorContext,
        ): Promise<AcwdProgramsList> => {
          return this.listPrograms(input, ctx);
        },
      },
      {
        name: "get_program",
        description:
          "Get one ACWD rebate program by id. The id must be a cuid returned from list_programs — never pass a program name.",
        inputSchema: programIdInput,
        readOnly: true,
        handler: async (
          input: ProgramIdInput,
          ctx: ConnectorContext,
        ): Promise<ProgramResponse> => {
          return this.getProgram(input.id, ctx);
        },
      },
      {
        name: "list_program_statuses",
        description:
          "Get Statuses that belong to a rebate program. Use when a user needs to know statuses available for a given program",
        inputSchema: programIdInput,
        readOnly: true,
        handler: async (
          input: ProgramIdInput,
          ctx: ConnectorContext,
        ): Promise<ListProgramStatusesResponse> => {
          return this.listProgramStatuses(input.id, ctx);
        },
      },
    ];
  }

  async healthCheck(): Promise<{ ok: boolean; message?: string }> {
    try {
      const response = await this.fetchImpl(`${this.baseUrl}/health`);
      if (!response.ok) {
        return {
          ok: false,
          message: `ACWD API health check failed with status ${response.status}`,
        };
      }
      return { ok: true };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unknown ACWD API error";
      return { ok: false, message };
    }
  }

  async listPrograms(
    query: {
      limit?: number;
      view?: "full" | "name";
    } = {},
    _context?: ConnectorContext,
  ): Promise<AcwdProgramsList> {
    const params = new URLSearchParams();
    if (query.limit !== undefined) {
      params.set("limit", String(query.limit));
    }
    if (query.view !== undefined) {
      params.set("view", query.view);
    }

    const url = `${this.baseUrl}/programs?${params.toString()}`;
    const response = await this.fetchImpl(url);

    if (!response.ok) {
      throw new AcwdApiError(
        `Failed to list programs: ${response.statusText}`,
        response.status,
      );
    }

    const json = await response.json();
    return acwdProgramsListSchema.parse(json);
  }

  async listProgramStatuses(
    id: string,
    _context?: ConnectorContext,
  ): Promise<ListProgramStatusesResponse> {
    const url = `${this.baseUrl}/programs/${id}/statuses`;
    const response = await this.fetchImpl(url);
    if (!response.ok)
      throw new AcwdApiError(`Failed to get program ${id}`, response.status);

    const json = await response.json();
    return listProgramStatusesResponseSchema.parse(json);
  }

  async getProgram(
    id: string,
    _context?: ConnectorContext,
  ): Promise<ProgramResponse> {
    const url = `${this.baseUrl}/programs/${id}`;
    const response = await this.fetchImpl(url);

    if (!response.ok) {
      throw new AcwdApiError(`Failed to get program: ${id}`, response.status);
    }

    const json = await response.json();
    return programResponseSchema.parse(json);
  }

  async lookupAccount(
    accountNo: string,
    postalCode: string,
    _context?: ConnectorContext,
  ): Promise<AcwdLookupPreview> {
    const params = new URLSearchParams({ accountNo, postalCode });
    const url = `${this.baseUrl}/properties/acwd/lookup?${params.toString()}`;
    const response = await this.fetchImpl(url);

    if (!response.ok) {
      throw new AcwdApiError(
        `Failed to lookup account: ${response.statusText}`,
        response.status,
      );
    }

    const json = await response.json();
    return acwdLookupPreviewSchema.parse(json);
  }
}

export class AcwdApiError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
  ) {
    super(message);
    this.name = "AcwdApiError";
  }
}
