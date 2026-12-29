import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const { getStaffUser, serviceDisabledResponse, publishDrafts, invalidatePublicViewerCache } = vi.hoisted(() => ({
  getStaffUser: vi.fn(),
  serviceDisabledResponse: vi.fn(),
  publishDrafts: vi.fn(),
  invalidatePublicViewerCache: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({ getStaffUser }));
vi.mock("@/lib/auth/service-guard", () => ({ serviceDisabledResponse }));
vi.mock("@/lib/events/draft-review", () => ({ publishDrafts }));
vi.mock("@/lib/events/queries", () => ({}));
vi.mock("@/lib/views/public-viewer-data", () => ({ invalidatePublicViewerCache }));

import { POST } from "@/app/api/v1/events/publish-drafts/route";
import { MAX_REVIEW_DRAFTS } from "@/lib/validations/events";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const EDITOR = { id: uuid(1), schoolId: uuid(2), role: "editor", status: "active", mustChangePassword: false, schoolSlug: "school-a" };
const DRAFTS = [{ id: uuid(10), version: 2 }, { id: uuid(11), version: 1 }];

const send = (body: unknown) =>
  POST(new NextRequest("http://localhost/api/v1/events/publish-drafts", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));

describe("POST /api/v1/events/publish-drafts", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    getStaffUser.mockResolvedValue(EDITOR);
    serviceDisabledResponse.mockResolvedValue(null);
  });

  it("answers 200 with a result per draft when only some were published", async () => {
    const results = [{ id: uuid(10), status: "published" }, { id: uuid(11), status: "changed" }];
    publishDrafts.mockResolvedValue(results);
    const response = await send({ drafts: DRAFTS });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ results });
    expect(publishDrafts).toHaveBeenCalledWith({ id: EDITOR.id, schoolId: EDITOR.schoolId, role: "editor" }, DRAFTS);
    expect(invalidatePublicViewerCache).toHaveBeenCalledWith("school-a");
  });

  it("leaves the public cache alone when nothing was published", async () => {
    publishDrafts.mockResolvedValue([{ id: uuid(10), status: "gone" }]);
    await send({ drafts: DRAFTS.slice(0, 1) });
    expect(invalidatePublicViewerCache).not.toHaveBeenCalled();
  });

  it.each([
    ["signed out", null, 401],
    ["a viewer", { ...EDITOR, role: "viewer" }, 403],
    ["a deactivated editor", { ...EDITOR, status: "deactivated" }, 403],
    ["an editor who must change the password", { ...EDITOR, mustChangePassword: true }, 403],
  ])("refuses %s", async (_who, user, status) => {
    getStaffUser.mockResolvedValue(user);
    expect((await send({ drafts: DRAFTS })).status).toBe(status);
    expect(publishDrafts).not.toHaveBeenCalled();
  });

  it("refuses a school without the calendar service", async () => {
    serviceDisabledResponse.mockResolvedValue(NextResponse.json({}, { status: 403 }));
    expect((await send({ drafts: DRAFTS })).status).toBe(403);
    expect(publishDrafts).not.toHaveBeenCalled();
  });

  it.each([
    ["broken JSON", "{"],
    ["no drafts", { drafts: [] }],
    ["a draft without its version", { drafts: [{ id: uuid(10) }] }],
    ["the same draft twice", { drafts: [DRAFTS[0], DRAFTS[0]] }],
    ["too many drafts", { drafts: Array.from({ length: MAX_REVIEW_DRAFTS + 1 }, (_, n) => ({ id: uuid(n), version: 1 })) }],
  ])("rejects %s", async (_what, body) => {
    expect((await send(body)).status).toBe(400);
    expect(publishDrafts).not.toHaveBeenCalled();
  });
});
