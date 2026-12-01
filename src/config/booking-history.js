const db = require("./db");

// Keep the villa details shown on an order independent of later catalog edits.
async function captureVillaDetails(connection, bookingId) {
  const backfill = bookingId === undefined;
  await connection.query(`INSERT INTO booking_villa_history
    (booking_id, villa_name, villa_location, villa_address, price_per_night, weekend_price,
     max_guests, bedrooms, bathrooms, area, villa_description, villa_rules, villa_status, villa_type_name, villa_image)
    SELECT b.id, v.name, v.location, v.address, v.price_per_night, v.weekend_price,
      v.max_guests, v.bedrooms, v.bathrooms, v.area, v.description, v.rules, v.status, vt.name,
      (SELECT image_url FROM villa_images WHERE villa_id=v.id AND is_main=1 ORDER BY id LIMIT 1)
    FROM bookings b LEFT JOIN villas v ON v.id=b.villa_id LEFT JOIN villa_types vt ON vt.id=v.type_id
    ${backfill ? "LEFT JOIN booking_villa_history h ON h.booking_id=b.id WHERE h.booking_id IS NULL" : "WHERE b.id=?"}
    ON DUPLICATE KEY UPDATE booking_id=VALUES(booking_id)`, backfill ? [] : [bookingId]);
}

async function initializeBookingHistory() {
  await captureVillaDetails(db);
}

module.exports = { captureVillaDetails, initializeBookingHistory };
