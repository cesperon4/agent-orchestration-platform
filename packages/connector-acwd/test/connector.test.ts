import { describe, expect, it, vi } from "vitest";
import {
  AcwdApiError,
  AcwdConnector,
  acwdProgramsListSchema,
} from "../src/index.js";

const ctx = { tenantId: "tenant_test", tenantSlug: "acwd-demo" };

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("AcwdConnector (unit)", () => {
  it("registers semantic tools with handlers", () => {
    const connector = new AcwdConnector({
      baseUrl: "http://example.test/api/v1",
      fetchImpl: vi.fn(),
    });

    const names = connector.getTools().map((tool) => tool.name);
    expect(names).toEqual([
      "lookup_acwd_account",
      "list_programs",
      "get_program",
      "list_program_statuses",
    ]);
    expect(connector.getTools().every((tool) => tool.readOnly)).toBe(true);
    expect(connector.getTools().every((tool) => typeof tool.handler === "function")).toBe(
      true,
    );
  });

  it("list_programs handler calls the programs endpoint", async () => {
    const payload = acwdProgramsListSchema.parse({
      view: "name",
      data: [{ id: "prog_1", name: "Turf Replacement" }],
      pagination: { limit: 1, nextCursor: null, hasMore: false },
    });

    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(payload));
    const connector = new AcwdConnector({
      baseUrl: "http://example.test/api/v1/",
      fetchImpl,
    });

    const tool = connector.getTools().find((t) => t.name === "list_programs")!;
    const result = await tool.handler({ limit: 1, view: "name" }, ctx);

    expect(fetchImpl).toHaveBeenCalledWith(
      "http://example.test/api/v1/programs?limit=1&view=name",
    );
    expect(result).toEqual(payload);
  });

  it("lookup_acwd_account handler surfaces API errors", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(
        jsonResponse({ message: "Billable account not found" }, 404),
      );
    const connector = new AcwdConnector({
      baseUrl: "http://example.test/api/v1",
      fetchImpl,
    });

    const tool = connector
      .getTools()
      .find((t) => t.name === "lookup_acwd_account")!;

    await expect(
      tool.handler({ accountNo: "00123456", postalCode: "94536" }, ctx),
    ).rejects.toMatchObject({
      name: "AcwdApiError",
      statusCode: 404,
    } satisfies Partial<AcwdApiError>);
  });

  it("healthCheck returns ok when the API is healthy", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(jsonResponse({ status: "ok" }));
    const connector = new AcwdConnector({
      baseUrl: "http://example.test/api/v1",
      fetchImpl,
    });

    await expect(connector.healthCheck()).resolves.toEqual({ ok: true });
    expect(fetchImpl).toHaveBeenCalledWith("http://example.test/api/v1/health");
  });
});
