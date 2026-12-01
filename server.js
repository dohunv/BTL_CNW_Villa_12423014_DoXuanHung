require("dotenv").config();
const app = require("./app");

const PORT = process.env.PORT || 3000;

const { initializeBookingHistory } = require("./src/config/booking-history");
initializeBookingHistory().then(() => {
  app.listen(PORT, process.env.VILLA_BOOKING_HOST || "127.0.0.1", () => {
    console.log(`Server đang chạy tại http://localhost:${PORT}`);
  });
}).catch(error => {
  console.error("Không thể khởi tạo lịch sử đặt phòng:", error.message);
  process.exit(1);
});
