import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formatShortDateRangeId } from "../dateFormat";

describe("formatShortDateRangeId", () => {
  it("formats same-month ranges concisely", () => {
    assert.equal(formatShortDateRangeId("2026-12-14", "2026-12-20"), "14–20 Des 2026");
  });

  it("formats a single-day range without duplication", () => {
    assert.equal(formatShortDateRangeId("2026-12-20", "2026-12-20"), "20 Des 2026");
  });

  it("formats cross-month ranges in the same year", () => {
    assert.equal(formatShortDateRangeId("2026-11-28", "2026-12-04"), "28 Nov–4 Des 2026");
  });

  it("formats cross-year ranges with both years", () => {
    assert.equal(formatShortDateRangeId("2026-12-28", "2027-01-03"), "28 Des 2026–3 Jan 2027");
  });

  it("falls back safely on invalid date keys", () => {
    assert.equal(formatShortDateRangeId("invalid", "2026-12-20"), "invalid–2026-12-20");
  });
});
