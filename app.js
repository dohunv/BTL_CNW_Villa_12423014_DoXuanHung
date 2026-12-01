const express = require("express");
const buildVillaAiReply = require("./src/controllers/villa-suggestions");
const booking = require("./src/controllers/booking");
const SessionStore = require("./src/config/session-store");
const path = require("path");
const fs = require("fs");
const multer = require("multer");
const session = require("express-session");
const passport = require("passport");

require("dotenv").config();
require("./src/config/passport");

const db = require("./src/config/db");
const adminRoutes = require("./src/routes/admin.routes");
const authRoutes = require("./src/routes/auth.routes");

const app = express();
app.locals.paymentLabels = {
  unpaid: "Chưa thu tiền", paid: "Đã thu tiền", not_required: "Không cần thanh toán",
  refund_pending: "Chờ hoàn tiền", refunded: "Đã hoàn tiền"
};
// ==========================
// UPLOAD AVATAR NGƯỜI DÙNG
// ==========================

const avatarUploadDir = path.join(__dirname, "public/assets/images/avatars");

if (!fs.existsSync(avatarUploadDir)) {
  fs.mkdirSync(avatarUploadDir, { recursive: true });
}

const avatarStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, avatarUploadDir);
  },

  filename: function (req, file, cb) {
    const uniqueName = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, uniqueName + path.extname(file.originalname).toLowerCase());
  }
});

const avatarFileFilter = function (req, file, cb) {
  const allowedTypes = /jpeg|jpg|png|webp/;
  const extName = allowedTypes.test(path.extname(file.originalname).toLowerCase());
  const mimeType = allowedTypes.test(file.mimetype);

  if (extName && mimeType) {
    cb(null, true);
  } else {
    cb(new Error("Chỉ cho phép upload ảnh jpg, jpeg, png hoặc webp"));
  }
};

const uploadAvatar = multer({
  storage: avatarStorage,
  fileFilter: avatarFileFilter,
  limits: {
    fileSize: 2 * 1024 * 1024
  }
});
// ==========================
// MIDDLEWARE
// ==========================



app.use((req, res, next) => {
  const origin = req.get("origin");
  if (req.method === "POST" && origin && URL.parse(origin)?.host !== req.get("host")) {
    return res.status(403).send("Nguồn gửi biểu mẫu không hợp lệ.");
  }
  next();
});
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(express.static(path.join(__dirname, "public")));

// Cấu hình session
app.use(
  session({
    secret: process.env.SESSION_SECRET,
    store: new SessionStore(),
    resave: false,
    saveUninitialized: false,
    cookie: {
      sameSite: "lax",
      maxAge: 24 * 60 * 60 * 1000
    }
  })
);

// Cấu hình passport
app.use(passport.initialize());
app.use(passport.session());

async function unreadMessages(user) {
  const admin = user.role === "admin";
  const [[result]] = await db.query(`SELECT COUNT(*) AS total FROM conversation_messages cm
    JOIN conversations c ON c.id=cm.conversation_id WHERE cm.is_read=0 AND
    ${admin ? "cm.sender_type='customer'" : "c.user_id=? AND cm.sender_type IN ('admin','ai')"}`,
    admin ? [] : [user.id]);
  return result.total;
}

// Cho phép tất cả file EJS dùng biến currentUser
app.use(async (req, res, next) => {
  try {
    if (req.session.user) {
      const [[account]] = await db.query("SELECT id,full_name,email,phone,avatar,role,status FROM users WHERE id=?", [req.session.user.id]);
      if (!account || account.status !== "active") return req.session.destroy(() => res.status(403).send("Tài khoản hiện không hoạt động."));
      req.session.user = account;
    }
    res.locals.currentUser = req.session.user || null;
    res.locals.unreadContactCount = 0;

    if (req.session.user) {
      res.locals.unreadContactCount = await unreadMessages(req.session.user);
    }

    next();
  } catch (error) {
    console.error("Lỗi đếm tin nhắn chưa đọc:", error);
    return next(error);
  }
});

// ==========================
// CẤU HÌNH EJS
// ==========================

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

// ==========================
// ROUTES GIAO DIỆN KHÁCH HÀNG
// ==========================

app.get("/", async (req, res) => {
  try {
    const [villas] = await db.query(`
      SELECT 
        v.id,
        v.type_id,
        v.name,
        v.slug,
        v.location,
        v.address,
        v.price_per_night,
        v.weekend_price,
        v.max_guests,
        v.bedrooms,
        v.bathrooms,
        v.area,
        v.description,
        v.status,
        vt.name AS type_name,
        vi.image_url AS main_image
      FROM villas v
      LEFT JOIN villa_types vt ON v.type_id = vt.id
      LEFT JOIN villa_images vi ON v.id = vi.villa_id AND vi.is_main = 1
      WHERE v.status = 'available' AND v.deleted_at IS NULL AND v.max_guests >= 1
      ORDER BY v.is_featured DESC, v.id DESC
      LIMIT 6
    `);

    const [[counts]] = await db.query("SELECT COUNT(*) AS available, COUNT(DISTINCT type_id) AS types, COUNT(DISTINCT location) AS locations FROM villas WHERE status='available' AND deleted_at IS NULL AND max_guests >= 1");
    res.render("pages/home", {
      availableCount: counts.available,
      counts,
      title: "VillaStay - Trang chủ",
      activePage: "home",
      villas
    });
  } catch (error) {
    console.error("Lỗi tải trang chủ:", error);
    res.status(500).send("Lỗi tải trang chủ");
  }
});

app.get("/villas", async (req, res) => {
  try {
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = 9;

    const keyword = req.query.keyword ? req.query.keyword.trim() : "";
    const type = req.query.type ? req.query.type.trim() : "all";

    const minBedrooms = req.query.min_bedrooms ? Number(req.query.min_bedrooms) : 0;
    const minBathrooms = req.query.min_bathrooms ? Number(req.query.min_bathrooms) : 0;
    const minGuests = req.query.min_guests ? Number(req.query.min_guests) : 0;
    const minPrice = req.query.min_price ? Number(req.query.min_price) : null;
    const maxPrice = req.query.max_price ? Number(req.query.max_price) : null;
    if ([minPrice, maxPrice].some(price => price !== null && (!Number.isFinite(price) || price < 0)) ||
        (minPrice !== null && maxPrice !== null && minPrice > maxPrice)) {
      return res.status(400).send("Vui lòng kiểm tra lại khoảng giá mỗi đêm.");
    }
    const minArea = req.query.min_area ? Number(req.query.min_area) : 0;

    let whereSql = `
      WHERE v.status = 'available' AND v.deleted_at IS NULL AND v.max_guests >= 1
    `;

    const params = [];
    const checkIn = String(req.query.check_in || "");
    const checkOut = String(req.query.check_out || "");
    const weekdayRate = "v.price_per_night";
    const weekendRate = "COALESCE(v.weekend_price, v.price_per_night)";
    let lowestRate = weekdayRate;
    let highestRate = weekdayRate;
    if (checkIn || checkOut) {
      if (!booking.validStay(checkIn, checkOut) || checkIn < booking.today()) return res.status(400).send("Vui lòng chọn đủ ngày nhận, trả phòng hợp lệ.");
      whereSql += ` AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.villa_id=v.id AND ${booking.effectiveStatus} IN ('pending','confirmed','completed') AND b.check_in < ? AND b.check_out > ?)`;
      params.push(checkOut,checkIn);
      const { weekdays, weekends } = booking.stayNights(checkIn, checkOut);
      if (weekends > 0) {
        lowestRate = weekdays ? `LEAST(${weekdayRate}, ${weekendRate})` : weekendRate;
        highestRate = weekdays ? `GREATEST(${weekdayRate}, ${weekendRate})` : weekendRate;
      }
    }

    if (keyword) {
      whereSql += `
        AND (
          v.name LIKE ?
          OR v.location LIKE ?
          OR v.address LIKE ?
          OR vt.name LIKE ?
        )
      `;

      const searchKeyword = `%${keyword}%`;
      params.push(searchKeyword, searchKeyword, searchKeyword, searchKeyword);
    }

    if (type !== "all") {
      whereSql += ` AND vt.name = ? `;
      params.push(type);
    }

    if (minBedrooms > 0) {
      whereSql += ` AND v.bedrooms >= ? `;
      params.push(minBedrooms);
    }

    if (minBathrooms > 0) {
      whereSql += ` AND v.bathrooms >= ? `;
      params.push(minBathrooms);
    }

    if (minGuests > 0) {
      whereSql += ` AND v.max_guests >= ? `;
      params.push(minGuests);
    }

    if (minPrice !== null) {
      whereSql += ` AND ${lowestRate} >= ? `;
      params.push(minPrice);
    }

    if (maxPrice !== null) {
      whereSql += ` AND ${highestRate} <= ? `;
      params.push(maxPrice);
    }

    if (minArea > 0) {
      whereSql += ` AND v.area >= ? `;
      params.push(minArea);
    }

    const [[countResult]] = await db.query(
      `
      SELECT COUNT(*) AS total
      FROM villas v
      LEFT JOIN villa_types vt ON v.type_id = vt.id
      ${whereSql}
      `,
      params
    );

    const totalItems = countResult.total;
    const totalPages = Math.ceil(totalItems / limit);
    const lastPage = Math.max(1, totalPages);
    if (page > lastPage) {
      const url = new URL(req.originalUrl, "http://localhost");
      url.searchParams.set("page", String(lastPage));
      return res.redirect("/villas" + url.search);
    }
    const offset = (page - 1) * limit;

    const [villas] = await db.query(
      `
      SELECT 
        ${lowestRate} AS lowest_rate,
        ${highestRate} AS highest_rate,
        v.id,
        v.type_id,
        v.name,
        v.slug,
        v.location,
        v.address,
        v.price_per_night,
        v.weekend_price,
        v.max_guests,
        v.bedrooms,
        v.bathrooms,
        v.area,
        v.description,
        v.status,
        vt.name AS type_name,
        (
          SELECT vi.image_url
          FROM villa_images vi
          WHERE vi.villa_id = v.id
            AND vi.is_main = 1
          LIMIT 1
        ) AS main_image
      FROM villas v
      LEFT JOIN villa_types vt ON v.type_id = vt.id
      ${whereSql}
      ORDER BY v.id DESC
      LIMIT ? OFFSET ?
      `,
      [...params, limit, offset]
    );

    const [villaTypes] = await db.query(`
      SELECT id, name
      FROM villa_types
      ORDER BY id ASC
    `);

    const bookingCode = req.session.bookingCode;
    if (bookingCode) delete req.session.bookingCode;
    const pageUrl = number => {
      const query = new URLSearchParams();
      for (const key of ["keyword","type","min_bedrooms","min_bathrooms","min_guests","min_price","max_price","min_area","check_in","check_out"]) {
        if (typeof req.query[key] === "string" && req.query[key]) query.set(key,req.query[key]);
      }
      query.set("page",number);
      return "/villas?" + query;
    };
    res.render("pages/villas", {
      checkIn, checkOut, bookingCode, pageUrl,
      title: "Danh sách villa",
      activePage: "villas",
      villas,
      villaTypes,
      currentPage: page,
      totalPages,
      keyword,
      selectedType: type,
      totalItems,

      filters: {
        min_bedrooms: minBedrooms,
        min_bathrooms: minBathrooms,
        min_guests: minGuests,
        min_price: minPrice,
        max_price: maxPrice,
        min_area: minArea
      }
    });
  } catch (error) {
    console.error("Lỗi lấy danh sách villa:", error);
    res.status(500).send("Lỗi lấy danh sách villa");
  }
});

app.get("/villa-detail/:id", async (req, res) => {
  try {
    const villaId = req.params.id;

    const [villas] = await db.query(
      `
      SELECT 
        v.*,
        vt.name AS type_name,
        vi.image_url AS main_image
      FROM villas v
      LEFT JOIN villa_types vt ON v.type_id = vt.id
      LEFT JOIN villa_images vi ON v.id = vi.villa_id AND vi.is_main = 1
      WHERE v.id = ? AND v.status='available' AND v.deleted_at IS NULL AND v.max_guests >= 1
      LIMIT 1
      `,
      [villaId]
    );

    if (villas.length === 0) {
      return res.status(404).send("Không tìm thấy villa");
    }

    const [images] = await db.query(
      `
      SELECT *
      FROM villa_images
      WHERE villa_id = ?
      ORDER BY is_main DESC, id ASC
      `,
      [villaId]
    );

    const { check_in, check_out } = req.query;
    const hasDates = booking.validStay(check_in, check_out) && check_in >= booking.today();
    const quote = hasDates ? booking.quote(villas[0], check_in, check_out) : null;
    const available = hasDates ? await booking.isAvailable(db, villaId, check_in, check_out) : null;
    res.set("Cache-Control", "no-store").render("pages/villa-detail", {
      quote, available,
      today: booking.today(), checkIn: hasDates ? check_in : "", checkOut: hasDates ? check_out : "",
      guests: Math.max(1, Math.min(villas[0].max_guests, parseInt(req.query.min_guests) || 1)),
      title: villas[0].name,
      activePage: "villas",
      villa: villas[0],
      images: images
    });
  } catch (error) {
    console.error("Lỗi lấy chi tiết villa:", error);
    res.status(500).send("Lỗi lấy chi tiết villa");
  }
});

app.get("/villa-detail/:id/availability", async (req, res) => {
  res.set("Cache-Control", "no-store");
  const { check_in, check_out } = req.query;
  if (!booking.validStay(check_in, check_out) || check_in < booking.today()) {
    return res.status(400).json({ message: "Vui lòng chọn ngày nhận và trả phòng hợp lệ." });
  }
  const [[villa]] = await db.query("SELECT id FROM villas WHERE id=? AND status='available' AND deleted_at IS NULL AND max_guests>=1", [req.params.id]);
  const available = !!villa && await booking.isAvailable(db, villa.id, check_in, check_out);
  res.json({ available });
});

app.get("/contact", (req, res) => {
  res.render("pages/contact", {
    title: "VillaStay - Liên hệ",
    activePage: "contact",
    success: req.query.success
  });
});
app.post("/contact", async (req, res) => {
  try {
    const contactText = key => typeof req.body[key] === "string" ? req.body[key].trim() : "";
    const full_name = contactText("full_name"), email = contactText("email");
    const phone = contactText("phone"), subject = contactText("subject"), message = contactText("message");
    if (!full_name || !subject || !message || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).send("Vui lòng nhập đầy đủ thông tin liên hệ");
    }

    const userId = req.session.user ? req.session.user.id : null;

    await db.query(
      `
      INSERT INTO contacts 
        (user_id, full_name, email, phone, subject, message, status, created_at, updated_at)
      VALUES 
        (?, ?, ?, ?, ?, ?, 'new', NOW(), NOW())
      `,
      [
        userId,
        full_name,
        email,
        phone || null,
        subject,
        message
      ]
    );

    res.redirect("/contact?success=1");
  } catch (error) {
    console.error("Lỗi gửi liên hệ:", error);
    res.status(500).send("Lỗi gửi liên hệ");
  }
});
function requireAdmin(req, res, next) {
  if (!req.session.user) return res.status(401).send("Vui lòng đăng nhập bằng tài khoản quản trị.");
  if (req.session.user.role !== "admin") return res.status(403).send("Chức năng dành cho quản trị viên.");
  next();
}
function requireCustomerSession(req, res, next) {
  if (!req.session.user) return res.status(401).send("Vui lòng đăng nhập để xem đơn của bạn.");
  next();
}
app.get("/my-bookings", requireCustomerSession, async (req,res) => {
  const [orders] = await db.query(`SELECT b.id,b.booking_code,b.total_price,${booking.effectivePayment} AS payment_status,b.guests,
      ${booking.effectiveStatus} AS status, DATE_FORMAT(b.check_in,'%Y-%m-%d') AS arrival,
      DATE_FORMAT(b.check_out,'%Y-%m-%d') AS departure, h.villa_name,h.villa_location
    FROM bookings b LEFT JOIN booking_villa_history h ON h.booking_id=b.id
    WHERE b.user_id=? ORDER BY b.id DESC`,[req.session.user.id]);
  res.render("pages/my-bookings", { orders, today: booking.today(), activePage: "bookings" });
});
app.post("/my-bookings/:id/cancel", requireCustomerSession, booking.transition("cancelled", true));
app.get("/my-inbox", requireAdmin, (req, res) => res.redirect("/admin/messages"));
app.use("/", authRoutes);

// ==========================
// ROUTES ADMIN
// ==========================

app.use("/admin", requireAdmin, adminRoutes);

// ==========================
// ROUTES TEST DATABASE
// ==========================

app.get("/api/check-db", async (req, res) => {
  try {
    const [rows] = await db.query("SELECT 1 + 1 AS result");

    res.json({
      message: "Kết nối cơ sở dữ liệu thành công",
      result: rows[0].result
    });
  } catch (error) {
    res.status(500).json({
      message: "Kết nối cơ sở dữ liệu thất bại"
    });
  }
});

app.post("/chat/send", async (req, res) => {
  try {
    if (!req.session.user) {
      return res.status(401).json({
        success: false,
        message: "Bạn cần đăng nhập để gửi tin nhắn"
      });
    }

    const { message } = req.body;

    if (!message || !message.trim()) {
      return res.status(400).json({
        success: false,
        message: "Nội dung tin nhắn không được để trống"
      });
    }

    const user = req.session.user;
    const cleanMessage = message.trim();

    const [existingConversations] = await db.query(
      `
      SELECT id
      FROM conversations
      WHERE user_id = ?
        AND status = 'open'
      ORDER BY id DESC
      LIMIT 1
      `,
      [user.id]
    );

    let conversationId;

    if (existingConversations.length > 0) {
      conversationId = existingConversations[0].id;
    } else {
      const [conversationResult] = await db.query(
        `
        INSERT INTO conversations
          (user_id, guest_name, guest_email, guest_phone, status, created_at, updated_at)
        VALUES
          (?, ?, ?, ?, 'open', NOW(), NOW())
        `,
        [
          user.id,
          user.full_name || "Khách hàng",
          user.email || "",
          user.phone || null
        ]
      );

      conversationId = conversationResult.insertId;
    }

    const [sent] = await db.query(
      `
      INSERT INTO conversation_messages
        (conversation_id, sender_type, message, is_read, created_at)
      VALUES
        (?, 'customer', ?, 0, NOW())
      `,
      [conversationId, cleanMessage]
    );

    const aiReply = await buildVillaAiReply(cleanMessage);

    const [reply] = await db.query(
      `
      INSERT INTO conversation_messages
        (conversation_id, sender_type, message, is_read, created_at)
      VALUES
        (?, 'ai', ?, 0, NOW())
      `,
      [conversationId, aiReply]
    );

    await db.query(
      `
      UPDATE conversations
      SET updated_at = NOW()
      WHERE id = ?
      `,
      [conversationId]
    );

    res.json({
      success: true,
      message: "Gửi tin nhắn thành công",
      conversationId,
      sentId: sent.insertId,
      replyId: reply.insertId,
      aiReply
    });
  } catch (error) {
    console.error("Lỗi gửi tin nhắn chat:", error);

    res.status(500).json({
      success: false,
      message: "Lỗi hệ thống khi gửi tin nhắn"
    });
  }
});
app.get("/chat/messages", async (req, res) => {
  try {
    if (!req.session.user) {
      return res.status(401).json({
        success: false,
        message: "Bạn cần đăng nhập"
      });
    }

    const user = req.session.user;

    const [conversations] = await db.query(
      `
      SELECT id
      FROM conversations
      WHERE user_id = ?
        AND status = 'open'
      ORDER BY id DESC
      LIMIT 1
      `,
      [user.id]
    );

    if (conversations.length === 0) {
      return res.json({
        success: true,
        messages: [], unreadCount: await unreadMessages(user)
      });
    }

    const conversationId = conversations[0].id;

    const [messages] = await db.query(
      `
      SELECT id, sender_type, message, is_read, created_at
      FROM conversation_messages
      WHERE conversation_id = ?
      ORDER BY created_at ASC, id ASC
      `,
      [conversationId]
    );

    await db.query(
      `
      UPDATE conversation_messages
      SET is_read = 1
      WHERE conversation_id = ?
        AND sender_type IN ('admin', 'ai')
        AND id IN (?)
      `,
      [conversationId, messages.length ? messages.map(message => message.id) : [0]]
    );

    res.json({
      success: true,
      conversationId,
      unreadCount: await unreadMessages(user),
      messages
    });
  } catch (error) {
    console.error("Lỗi lấy tin nhắn chat:", error);

    res.status(500).json({
      success: false,
      message: "Lỗi tải tin nhắn"
    });
  }
});
app.post("/booking/create", booking.create);
app.get("/booking/review/:id", booking.showReview);

function redirectAfterAccountUpdate(req, res) {
  if (req.session.bookingReviews?.some(review => review.id === req.body.review_id)) {
    return res.redirect(303, "/booking/review/" + req.body.review_id);
  }
  const referrer = URL.parse(req.get("Referrer") || "");
  if (!referrer || referrer.host !== req.get("host") || referrer.pathname.startsWith("//")) return res.redirect("/");
  res.redirect(referrer.pathname === "/booking/create" ? "/villas" : referrer.pathname + referrer.search);
}

app.post("/account/avatar", (req,res,next) => req.session.user ? next() : res.sendStatus(401), uploadAvatar.single("avatar"), async (req, res) => {
  try {
    if (!req.session.user) {
      return res.redirect("/?login_required=1");
    }

    if (!req.file) {
      return res.status(400).send("Vui lòng chọn ảnh avatar");
    }

    const avatarUrl = `/assets/images/avatars/${req.file.filename}`;

    await db.query(
      `
      UPDATE users
      SET avatar = ?
      WHERE id = ?
      `,
      [avatarUrl, req.session.user.id]
    );

    req.session.user.avatar = avatarUrl;

    redirectAfterAccountUpdate(req, res);
  } catch (error) {
    console.error("Lỗi cập nhật avatar:", error);
    res.status(500).send("Lỗi cập nhật avatar");
  }
});

app.post("/account/update", async (req, res) => {
  try {
    if (!req.session.user) {
      return res.redirect("/?login_required=1");
    }

    const { full_name, phone } = req.body;

    if (!full_name || !full_name.trim()) {
      return res.status(400).send("Họ tên không được để trống");
    }

    await db.query(
      `
      UPDATE users
      SET full_name = ?,
          phone = ?
      WHERE id = ?
      `,
      [
        full_name.trim(),
        phone || null,
        req.session.user.id
      ]
    );

    req.session.user.full_name = full_name.trim();
    req.session.user.phone = phone || null;

    redirectAfterAccountUpdate(req, res);
  } catch (error) {
    console.error("Lỗi cập nhật thông tin tài khoản:", error);
    res.status(500).send("Lỗi cập nhật thông tin tài khoản");
  }
});
// ==========================
// 404
// ==========================

app.use((req, res) => {
  res.status(404).send("Không tìm thấy trang");
});

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status = Number(error.status) || 500;
  if (status >= 500) console.error("Lỗi ứng dụng:", error.code || error.name);
  res.status(status).send(status >= 500 ? "Không thể xử lý yêu cầu." : error.message);
});
module.exports = app;
