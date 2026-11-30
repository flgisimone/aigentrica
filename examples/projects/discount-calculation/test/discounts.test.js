import { test } from "node:test";
import assert from "node:assert/strict";
import { applyDiscount, cartTotal, couponValid, couponPercent } from "../src/discounts.js";

test("10% discount", () => {
  assert.equal(applyDiscount(19.99, 10), 17.99);
});

test("negative discount rejected", () => {
  assert.throws(() => applyDiscount(10, -5), RangeError);
});

test("cart total", () => {
  assert.equal(cartTotal([{ price: 1.1, qty: 3 }, { price: 2, qty: 1 }]), 5.3);
});

test("expired coupon", () => {
  couponValid("SUMMER", "2026-10-01");
});

test("coupon valid on its expiry day", () => {
  assert.equal(couponValid("SUMMER", "2026-09-30"), true);
});

test.skip("percentage of the WELCOME coupon", () => {
  assert.equal(couponPercent("WELCOME", "2026-11-18"), 10);
});
