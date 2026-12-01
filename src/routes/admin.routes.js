const express = require("express");
const multer = require("multer");
const path = require("path");
const fs = require("fs");

const router = express.Router();
const booking = require("../controllers/booking");
const adminController = require("../controllers/admin.controller");

// ==========================
// CẤU HÌNH UPLOAD ẢNH VILLA
// ==========================

// Đường dẫn thư mục lưu ảnh upload
const uploadDir = path.join(__dirname, "../../public/assets/images/villas");

// Nếu chưa có thư mục thì tự tạo
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadDir);
  },

  filename: function (req, file, cb) {
    const uniqueName = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, uniqueName + path.extname(file.originalname).toLowerCase());
  }
});

const fileFilter = function (req, file, cb) {
  const allowedTypes = /jpeg|jpg|png|webp/;
  const extName = allowedTypes.test(path.extname(file.originalname).toLowerCase());
  const mimeType = allowedTypes.test(file.mimetype);

  if (extName && mimeType) {
    cb(null, true);
  } else {
    cb(new Error("Chỉ cho phép upload ảnh jpg, jpeg, png hoặc webp"));
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 5 * 1024 * 1024 // tối đa 5MB
  }
});

// ==========================
// DASHBOARD
// ==========================

router.get("/", adminController.dashboard);

// API lấy dữ liệu villa cho modal
router.get("/api/villas", adminController.getVillasApi);

// ==========================
// QUẢN LÝ VILLA
// ==========================

router.get("/villas", adminController.listVillas);
router.get("/villas/add", adminController.showAddVilla);

// Thêm villa có thể kèm ảnh chính
router.post(
  "/villas/add",
  upload.fields([
    { name: "main_image", maxCount: 1 },
    { name: "gallery_images", maxCount: 10 }
  ]),
  adminController.addVilla
);

router.get("/villas/edit/:id", adminController.showEditVilla);

// Sửa villa có thể upload ảnh chính mới
router.post(
  "/villas/edit/:id",
  upload.fields([
    { name: "main_image", maxCount: 1 },
    { name: "gallery_images", maxCount: 10 }
  ]),
  adminController.updateVilla
);

router.post("/villas/delete/:id", adminController.deleteVilla);

// ==========================
// QUẢN LÝ ĐẶT PHÒNG
// ==========================

router.get("/bookings", adminController.listBookings);
router.post("/bookings/confirm/:id", booking.transition("confirmed"));
router.post("/bookings/cancel/:id", booking.transition("cancelled"));
router.post("/bookings/complete/:id", booking.transition("completed"));
router.post("/bookings/refund/:id", booking.transition("refunded"));
router.post("/bookings/paid/:id", booking.transition("paid"));
router.post("/bookings/delete/:id", adminController.deleteBooking);

// ==========================
// QUẢN LÝ LIÊN HỆ
// ==========================
router.get("/messages", adminController.listMessages);
router.get("/messages/:id/ai-suggest", adminController.suggestAiReply);
router.get("/messages/:id", adminController.getConversationMessages);
router.post("/messages/:id/read", adminController.readConversation);
router.post("/messages/:id/reply", adminController.replyConversation);

router.get("/contacts", adminController.listContacts);
router.post("/contacts/read/:id", adminController.markContactRead);
router.post("/contacts/delete/:id", adminController.deleteContact);

// ==========================
// QUẢN LÝ NGƯỜI DÙNG
// ==========================

router.get("/users", adminController.listUsers);
router.post("/users/lock/:id", adminController.lockUser);
router.post("/users/unlock/:id", adminController.unlockUser);

module.exports = router;
