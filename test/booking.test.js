const test = require("node:test");
const assert = require("node:assert/strict");
const { validStay, priceForStay } = require("../src/controllers/booking");

test("ngày lưu trú phải tồn tại và ngày trả sau ngày nhận", () => {
  assert.equal(validStay("2028-02-29", "2028-03-01"), true);
  assert.equal(validStay("2027-02-29", "2027-03-01"), false);
  assert.equal(validStay("2030-01-04", "2030-01-04"), false);
  assert.equal(validStay("2030-01-05", "2030-01-04"), false);
});

test("tính giá đêm thứ Sáu, thứ Bảy và thuế 10% như báo giá", () => {
  const villa = { price_per_night: 2900000, weekend_price: 3500000 };
  assert.equal(priceForStay(villa, "2030-01-04", "2030-01-06"), 7700000);
  assert.equal(priceForStay(villa, "2030-01-04", "2030-01-11"), 23650000);
  assert.equal(priceForStay({ ...villa, weekend_price: null }, "2030-01-04", "2030-01-06"), 6380000);
});

test("giữ đúng phần thập phân và giới hạn DECIMAL(14,2) sau thuế", () => {
  const oneNight = rate => priceForStay({price_per_night:rate}, "2030-01-07", "2030-01-08");
  assert.equal(oneNight("3900000.03"), 4290000.03);
  assert.equal(oneNight("5.00"), 6);
  assert.equal(oneNight("909090909090.99"), 999999999999.99);
  assert.throws(() => oneNight("909090909091.00"), {status:422});
});
