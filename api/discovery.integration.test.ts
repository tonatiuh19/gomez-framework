import { describe, expect, it } from "vitest";
import request from "supertest";
import { createServer } from "./index";

describe("discovery wizard API", () => {
  const app = createServer();
  const email = `discovery-test-${Date.now()}@example.com`;

  it("creates, saves outcome, and loads submission", async () => {
    const create = await request(app).post("/api/discovery").send({
      company_name: "Test Co",
      contact_name: "Felix Test",
      contact_email: email,
      contact_phone: "",
      industry: "Software",
      prepared_for: "",
      target_go_live: "",
    });
    expect(create.status).toBe(201);
    expect(create.body.publicId).toBeTruthy();
    expect(create.body.resumeToken).toBeTruthy();
    expect(create.body.currentChapter).toBe("outcome");

    const { publicId, resumeToken } = create.body;
    const save = await request(app)
      .put(`/api/discovery/${publicId}/chapter/outcome`)
      .send({
        token: resumeToken,
        data: {
          primary_pains: ["leads_pipeline_messy"],
          secondary_pains: [],
          other_pain: "",
          success_90_days: "Clear pipeline in one place",
          day_to_day_owner: "Ops lead",
        },
      });
    expect(save.status).toBe(200);
    expect(save.body.saved).toBe(true);

    const load = await request(app)
      .get(`/api/discovery/${publicId}`)
      .query({ token: resumeToken });
    expect(load.status).toBe(200);
    expect(load.body.contact.company_name).toBe("Test Co");
    expect(load.body.outcome.success_90_days).toBe(
      "Clear pipeline in one place",
    );
  }, 60_000);
});
