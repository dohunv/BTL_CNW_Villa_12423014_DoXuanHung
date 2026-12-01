// Both the booking form and the server use the same nightly rates and tax rounding.
(function () {
  function stayNights(start, end) {
    const first = Date.parse(start);
    const nights = (Date.parse(end) - first) / 86400000;
    let weekends = Math.floor(nights / 7) * 2;
    for (let i = 0; i < nights % 7; i++) {
      const weekday = new Date(first + i * 86400000).getUTCDay();
      if (weekday === 5 || weekday === 6) weekends++;
    }
    return { weekdays: nights - weekends, weekends };
  }

  function quote(villa, start, end) {
    const { weekdays, weekends } = stayNights(start, end);
    const weekdayRate = Number(villa.price_per_night);
    const weekendRate = Number(villa.weekend_price ?? villa.price_per_night);
    const rates = [];
    if (weekdays) rates.push(weekdayRate);
    if (weekends) rates.push(weekendRate);
    const subtotalCents = weekdays * Math.round(weekdayRate * 100) + weekends * Math.round(weekendRate * 100);
    // VAT is 10%, rounded to the nearest whole VND. Keep money in hundredths until display.
    const tax = Math.floor((subtotalCents + 500) / 1000);
    const totalCents = subtotalCents + tax * 100;
    return {
      nights: weekdays + weekends, low: Math.min(...rates), high: Math.max(...rates),
      subTotal: subtotalCents / 100, tax,
      total: totalCents <= 99999999999999 ? totalCents / 100 : null
    };
  }

  const pricing = { stayNights, quote };
  if (typeof module !== "undefined" && module.exports) module.exports = pricing;
  else window.stayPricing = pricing;
})();
