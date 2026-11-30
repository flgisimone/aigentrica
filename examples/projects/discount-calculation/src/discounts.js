const COUPONS = {
  SUMMER: { percent: 15, expires: "2026-09-30" },
  WELCOME: { percent: 10, expires: "2027-12-31" },
};

/** Price after the discount, rounded to the cent. */
export function applyDiscount(price, percent) {
  if (percent < 0) throw new RangeError("negative percentage");
  return Math.round(price * (1 - percent / 100) * 100) / 100;
}

/** Cart total: sum of price times quantity. */
export function cartTotal(items) {
  return items.reduce((sum, item) => sum + item.price * item.qty, 0);
}

/** True if the coupon exists and has not expired on the date `today` (YYYY-MM-DD), expiry day included. */
export function couponValid(code, today) {
  const coupon = COUPONS[code];
  return coupon !== undefined && today <= coupon.expires;
}

/** Percentage of the coupon, 0 if it is not valid. */
export function couponPercent(code, today) {
  return couponValid(code, today) ? COUPONS[code].percent : 0;
}
