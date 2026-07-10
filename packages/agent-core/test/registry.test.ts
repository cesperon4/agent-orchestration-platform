import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ToolNotFoundError, ToolRegistry } from "../src/tools/registry.js";
import { createTestConnector, createTestTool, testCtx } from "./helpers.js";

describe("ToolRegistry (unit)", () => {
  it("registers tools from connectors into a flat map", () => {
    const registry = new ToolRegistry();
    registry.registerFromConnectors([
      createTestConnector([
        createTestTool({
          name: "lookup_acwd_account",
          handler: vi.fn(),
        }),
        createTestTool({
          name: "list_programs",
          handler: vi.fn(),
        }),
      ]),
    ]);

    expect(registry.listToolSchemas().map((tool) => tool.name)).toEqual([
      "lookup_acwd_account",
      "list_programs",
    ]);
  });

  it("registers tools from list of Tool Definition into a flat map", () => {
    const registery = new ToolRegistry();
    registery.registerTools([
      createTestTool({
        name: "lookup_acwd_account",
        handler: vi.fn(),
      }),
      createTestTool({
        name: "list_programs",
        handler: vi.fn(),
      }),
    ]);

    expect(registery.listToolSchemas().map((tool) => tool.name)).toEqual([
      "lookup_acwd_account",
      "list_programs",
    ]);
  });

  it("throws when two connectors expose the same tool name", () => {
    const registry = new ToolRegistry();
    const duplicate = createTestTool({
      name: "list_programs",
      handler: vi.fn(),
    });

    registry.registerFromConnectors([createTestConnector([duplicate])]);

    expect(() =>
      registry.registerFromConnectors([createTestConnector([duplicate])]),
    ).toThrow("Duplicate tool name: list_programs");
  });

  it("throws when two tools expost the same tool name", () => {
    const registry = new ToolRegistry();

    const duplicate = createTestTool({
      name: "list_programs",
      handler: vi.fn(),
    });

    registry.registerTools([duplicate]);

    expect(() => {
      registry.registerFromConnectors([
        createTestConnector([
          createTestTool({ name: "list_programs", handler: vi.fn() }),
        ]),
      ]);
    }).toThrow("Duplicate tool name: list_programs");
  });

  it("converts Zod input schemas to LLM tool parameters", () => {
    const registry = new ToolRegistry();
    registry.registerFromConnectors([
      createTestConnector([
        createTestTool({
          name: "lookup_acwd_account",
          description: "Look up an ACWD account",
          inputSchema: z.object({
            accountNo: z.string(),
            postalCode: z.string(),
          }),
          handler: vi.fn(),
        }),
      ]),
    ]);

    const [schema] = registry.listToolSchemas();
    expect(schema).toMatchObject({
      name: "lookup_acwd_account",
      description: "Look up an ACWD account",
    });
    expect(schema.parameters).toMatchObject({
      type: "object",
      properties: {
        accountNo: { type: "string" },
        postalCode: { type: "string" },
      },
    });
  });

  it("parses args with Zod before calling the handler", async () => {
    const handler = vi.fn().mockResolvedValue({ ok: true });
    const registry = new ToolRegistry();
    registry.registerFromConnectors([
      createTestConnector([
        createTestTool({
          name: "echo_tool",
          inputSchema: z.object({
            accountNo: z.string(),
            limit: z.coerce.number().int(),
          }),
          handler,
        }),
      ]),
    ]);

    await registry.execute(
      "echo_tool",
      { accountNo: "00123456", limit: "3" },
      testCtx,
    );

    expect(handler).toHaveBeenCalledWith(
      { accountNo: "00123456", limit: 3 },
      testCtx,
    );
  });

  it("throws ToolNotFoundError for unknown tools", async () => {
    const registry = new ToolRegistry();

    await expect(
      registry.execute("missing_tool", {}, testCtx),
    ).rejects.toBeInstanceOf(ToolNotFoundError);
  });

  it("rejects invalid args before calling the handler", async () => {
    const handler = vi.fn();
    const registry = new ToolRegistry();
    registry.registerFromConnectors([
      createTestConnector([
        createTestTool({
          name: "strict_tool",
          inputSchema: z.object({ accountNo: z.string().min(1) }),
          handler,
        }),
      ]),
    ]);

    await expect(
      registry.execute("strict_tool", { accountNo: "" }, testCtx),
    ).rejects.toThrow();
    expect(handler).not.toHaveBeenCalled();
  });
});
