import { describe, expect, it } from "vitest";
import { DateSchema } from "@/lib/validations/rooms";

describe("DateSchema", () => {
  it("accepts real calendar dates", () => {
    expect(DateSchema.safeParse("2026-02-28").success).toBe(true);
    expect(DateSchema.safeParse("2028-02-29").success).toBe(true);
  });
  it("rejects dates that do not exist instead of rolling them over", () => {
    for (const d of ["2026-02-29", "2026-02-30", "2026-02-31", "2026-04-31", "2026-12-32", "2026-13-01"]) {
      expect(DateSchema.safeParse(d).success, d).toBe(false);
    }
  });
});
