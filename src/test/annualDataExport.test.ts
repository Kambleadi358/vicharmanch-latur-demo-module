import { describe, expect, it } from "vitest";
import { escapeReportHtml, matchesAnnualYear } from "@/lib/annualDataExport";

describe("annual data export year matching", () => {
  it("includes calendar and fiscal labels beginning with the selected year", () => {
    expect(matchesAnnualYear({ year: "2026" }, "2026")).toBe(true);
    expect(matchesAnnualYear({ year: "2026-27" }, "2026")).toBe(true);
  });

  it("includes archived rows for their archive year and excludes other years", () => {
    expect(matchesAnnualYear({ year: "2024", archived_year: "2026" }, "2026")).toBe(true);
    expect(matchesAnnualYear({ year: "2025" }, "2026")).toBe(false);
  });

  it("uses the event date before the created timestamp", () => {
    expect(matchesAnnualYear({ date: "14/04/2026", created_at: "2025-12-01T10:00:00Z" }, "2026")).toBe(true);
    expect(matchesAnnualYear({ date: "14/04/2025", created_at: "2026-12-01T10:00:00Z" }, "2026")).toBe(false);
  });

  it("uses the Indian calendar year for timestamp-only records", () => {
    expect(matchesAnnualYear({ created_at: "2026-12-31T20:00:00Z" }, "2027")).toBe(true);
  });

  it("escapes record text before inserting it into a printable report", () => {
    expect(escapeReportHtml(`<b title='x'>&`)).toBe("&lt;b title=&#39;x&#39;&gt;&amp;");
  });
});