import { describe, expect, it } from "vitest";
import { AcwdConnector } from "../src/index.js";

const integrationEnabled = process.env.INTEGRATION === "1";
const baseUrl =
  process.env.ACWD_API_BASE_URL ?? "http://localhost:3000/api/v1";
const testAccountNo = process.env.ACWD_TEST_ACCOUNT_NO;
const testPostalCode = process.env.ACWD_TEST_POSTAL_CODE;

const ctx = { tenantId: "tenant_integration", tenantSlug: "acwd-demo" };

describe.skipIf(!integrationEnabled)(
  "AcwdConnector (integration — requires fast-acwd-api)",
  () => {
    const connector = new AcwdConnector({ baseUrl });

    it("healthCheck reaches the live API", async () => {
      await expect(connector.healthCheck()).resolves.toEqual({ ok: true });
    });

    it("list_programs handler returns data from the live API", async () => {
      const tool = connector.getTools().find((t) => t.name === "list_programs")!;
      const result = await tool.handler({ limit: 1, view: "name" }, ctx);

      expect(result.data.length).toBeGreaterThan(0);
      expect(result.data[0]).toMatchObject({
        id: expect.any(String),
        name: expect.any(String),
      });
    });

    it.skipIf(!testAccountNo || !testPostalCode)(
      "lookup_acwd_account handler returns a preview for a known account",
      async () => {
        const tool = connector
          .getTools()
          .find((t) => t.name === "lookup_acwd_account")!;

        const result = await tool.handler(
          { accountNo: testAccountNo!, postalCode: testPostalCode! },
          ctx,
        );

        expect(result).toMatchObject({
          accountNo: expect.any(String),
          postalCode: expect.any(String),
          streetLine1: expect.any(String),
          city: expect.any(String),
        });
      },
    );
  },
);
