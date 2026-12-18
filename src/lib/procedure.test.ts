// გაშვება: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { addDays, planProcedure, tenderMinDays, todayTbilisi } from "./procedure.ts";

const today = "2026-12-18";

test("ზღვარს ქვემოთ — გამარტივებული შესყიდვა", () => {
  assert.equal(planProcedure({ orgType: "gov", category: "goods", value: 9_999 }, today).code, "SMP");
  assert.equal(planProcedure({ orgType: "gov", category: "works", value: 19_999 }, today).code, "SMP");
});

test("ზღვარზე და ზემოთ — ელექტრონული ტენდერი", () => {
  const p = planProcedure({ orgType: "gov", category: "goods", value: 10_000 }, today);
  assert.equal(p.code, "NAT");
  assert.equal(p.minDays, 7);
  assert.equal(planProcedure({ orgType: "gov", category: "works", value: 20_000 }, today).code, "NAT");
});

test("მინიმალური ვადები", () => {
  assert.equal(tenderMinDays("goods", 149_999), 7);
  assert.equal(tenderMinDays("services", 150_000), 10);
  assert.equal(tenderMinDays("works", 299_999), 10);
  assert.equal(tenderMinDays("works", 300_000), 20);
});

test("გარანტია სავალდებულოა ≥ 200 000 ₾", () => {
  assert.equal(planProcedure({ orgType: "gov", category: "goods", value: 199_999 }, today).guaranteeRequired, false);
  assert.equal(planProcedure({ orgType: "gov", category: "goods", value: 200_000 }, today).guaranteeRequired, true);
});

test("წინადადებების დასრულების თარიღი = ხვალ + მინ. ვადა", () => {
  const p = planProcedure({ orgType: "gov", category: "goods", value: 85_000 }, today);
  assert.ok(p.steps.some((s) => s.when === "26.12.2026"));
});

test("B2B, საპროექტო, გადაუდებელი", () => {
  assert.equal(planProcedure({ orgType: "b2b", category: "goods", value: 1e6 }, today).code, "B2B");
  assert.equal(planProcedure({ orgType: "gov", category: "services", value: 50_000, design: true }, today).code, "CNT");
  assert.equal(planProcedure({ orgType: "gov", category: "goods", value: 50_000, urgent: true }, today).code, "SMP");
});

test("თარიღები", () => {
  assert.equal(addDays("2026-12-30", 3), "2027-01-02");
  assert.equal(todayTbilisi(new Date("2026-12-18T21:30:00Z")), "2026-12-19");
});
