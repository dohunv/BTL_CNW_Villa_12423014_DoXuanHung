const booking = require("./booking");
const buildVillaAiReply = require("./villa-suggestions");
const db = require("../config/db");
const { unlink } = require("node:fs/promises");

// ==========================
// DASHBOARD
// ==========================

exports.dashboard = async (req, res) => {
  try {
    const { start_date, end_date } = req.query;
    console.log("Dashboard nhận ngày:", start_date, end_date);

    const hasDateFilter = start_date && end_date;

    const bookingDateCondition = hasDateFilter
      ? " AND DATE(b.created_at) BETWEEN ? AND ? "
      : "";

    const bookingWhereDateCondition = hasDateFilter
      ? " AND DATE(created_at) BETWEEN ? AND ? "
      : "";

    const paymentDateCondition = hasDateFilter
      ? " AND DATE(COALESCE(paid_at, created_at)) BETWEEN ? AND ? "
      : "";

    const contactDateCondition = hasDateFilter
      ? " AND DATE(created_at) BETWEEN ? AND ? "
      : "";

    const dateParams = hasDateFilter ? [start_date, end_date] : [];

    // ==========================
    // THỐNG KÊ VILLA - TOÀN HỆ THỐNG
    // ==========================

    const [[villaCount]] = await db.query(`
      SELECT COUNT(*) AS total 
      FROM villas
      WHERE deleted_at IS NULL
    `);

    const [[availableVillaCount]] = await db.query(`
      SELECT COUNT(*) AS total 
      FROM villas
      WHERE status = 'available' AND deleted_at IS NULL
    `);

    const [[maintenanceVillaCount]] = await db.query(`
      SELECT COUNT(*) AS total 
      FROM villas
      WHERE status = 'maintenance' AND deleted_at IS NULL
    `);

    // ==========================
    // THỐNG KÊ BOOKING THEO NGÀY
    // ==========================

    const [[bookingCount]] = await db.query(
      `
      SELECT COUNT(*) AS total 
      FROM bookings
      WHERE 1 = 1
      ${bookingWhereDateCondition}
      `,
      dateParams
    );

    const [[pendingBookingCount]] = await db.query(
      `
      SELECT COUNT(*) AS total 
      FROM bookings b
      WHERE ${booking.effectiveStatus} = 'pending'
      ${bookingWhereDateCondition}
      `,
      dateParams
    );

    const [[confirmedBookingCount]] = await db.query(
      `
      SELECT COUNT(*) AS total 
      FROM bookings
      WHERE status = 'confirmed'
      ${bookingWhereDateCondition}
      `,
      dateParams
    );

    const [[completedBookingCount]] = await db.query(
      `
      SELECT COUNT(*) AS total 
      FROM bookings
      WHERE status = 'completed'
      ${bookingWhereDateCondition}
      `,
      dateParams
    );

    const [[cancelledBookingCount]] = await db.query(
      `
      SELECT COUNT(*) AS total 
      FROM bookings
      WHERE status = 'cancelled'
      ${bookingWhereDateCondition}
      `,
      dateParams
    );

    // ==========================
    // THỐNG KÊ USER - TOÀN HỆ THỐNG
    // ==========================

    const [[userCount]] = await db.query(`
      SELECT COUNT(*) AS total 
      FROM users
      WHERE role = 'customer'
    `);

    // ==========================
    // THỐNG KÊ CONTACT THEO NGÀY
    // ==========================

    const [[contactCount]] = await db.query(
      `
      SELECT COUNT(*) AS total 
      FROM contacts
      WHERE 1 = 1
      ${contactDateCondition}
      `,
      dateParams
    );

    const [[newContactCount]] = await db.query(
      `
      SELECT COUNT(*) AS total 
      FROM contacts
      WHERE status = 'new'
      ${contactDateCondition}
      `,
      dateParams
    );

    // ==========================
    // DOANH THU THEO NGÀY
    // ==========================

    const [[revenueCompleted]] = await db.query(
      `
      SELECT COALESCE(SUM(total_price), 0) AS total 
      FROM bookings
      WHERE status = 'completed'
      ${bookingWhereDateCondition}
      `,
      dateParams
    );

    const [[revenuePaid]] = await db.query(
      `
      SELECT COALESCE(SUM(CASE WHEN status=\'refunded\' THEN -amount ELSE amount END), 0) AS total 
      FROM payments
      WHERE status IN ('paid','refunded')
      ${paymentDateCondition}
      `,
      dateParams
    );

    // ==========================
    // ĐƠN ĐẶT PHÒNG GẦN ĐÂY THEO NGÀY
    // ==========================

    const [recentBookings] = await db.query(
      `
      SELECT 
        b.id,
        b.booking_code,
        b.customer_name,
        b.customer_phone,
        b.check_in,
        b.check_out,
        b.guests,
        b.total_price,
        ${booking.effectiveStatus} AS status,
        ${booking.effectivePayment} AS payment_status,
        h.villa_name
      FROM bookings b
      LEFT JOIN booking_villa_history h ON h.booking_id = b.id
      WHERE 1 = 1
      ${bookingDateCondition}
      ORDER BY b.id DESC
      LIMIT 6
      `,
      dateParams
    );

    // ==========================
    // LIÊN HỆ MỚI THEO NGÀY
    // ==========================

    const [newContacts] = await db.query(
      `
      SELECT 
        id,
        full_name,
        email,
        phone,
        subject,
        status,
        created_at
      FROM contacts
      WHERE 1 = 1
      ${contactDateCondition}
      ORDER BY id DESC
      LIMIT 6
      `,
      dateParams
    );

    // ==========================
    // VILLA CẦN CHÚ Ý - TOÀN HỆ THỐNG
    // ==========================

    const [attentionVillas] = await db.query(`
      SELECT 
        v.id,
        v.name,
        v.status,
        v.price_per_night,
        v.location,
        vi.image_url AS main_image
      FROM villas v
      LEFT JOIN villa_images vi 
        ON v.id = vi.villa_id AND vi.is_main = 1
      WHERE 
        v.deleted_at IS NULL
        AND (
          v.status <> 'available'
          OR vi.id IS NULL
          OR v.description IS NULL
          OR v.description = ''
        )
      ORDER BY v.id DESC
      LIMIT 6
    `);

    // ==========================
    // BIỂU ĐỒ DOANH THU THEO THÁNG
    // ==========================

    const [monthlyRevenue] = await db.query(
      `
      WITH RECURSIVE months (first_day, n) AS (
        SELECT CAST(DATE_FORMAT(COALESCE(?, CURRENT_DATE), '%Y-%m-01') AS DATE), 1
        UNION ALL
        SELECT first_day - INTERVAL 1 MONTH, n + 1 FROM months WHERE n < 6
      )
      SELECT DATE_FORMAT(m.first_day, '%m/%Y') AS month, COALESCE(SUM(b.total_price),0) AS revenue
      FROM months m LEFT JOIN bookings b
        ON b.status='completed' AND b.created_at >= m.first_day
        AND b.created_at < m.first_day + INTERVAL 1 MONTH
        ${bookingDateCondition}
      ${hasDateFilter ? "WHERE m.first_day + INTERVAL 1 MONTH > ?" : ""}
      GROUP BY m.first_day ORDER BY m.first_day
      `,
      hasDateFilter ? [end_date, ...dateParams, start_date] : [null]
    );

    // ==========================
    // BIỂU ĐỒ TRẠNG THÁI ĐƠN THEO NGÀY
    // ==========================

    const [bookingStatusStats] = await db.query(
      `
      SELECT 
        ${booking.effectiveStatus} AS display_status,
        COUNT(*) AS total
      FROM bookings b
      WHERE 1 = 1
      ${bookingWhereDateCondition}
      GROUP BY display_status
      `,
      dateParams
    );

    res.render("admin/dashboard", {
      title: "Dashboard quản trị",
      activePage: "dashboard",

      startDate: start_date || "",
      endDate: end_date || "",

      stats: {
        villaCount: villaCount.total,
        availableVillaCount: availableVillaCount.total,
        maintenanceVillaCount: maintenanceVillaCount.total,

        bookingCount: bookingCount.total,
        pendingBookingCount: pendingBookingCount.total,
        confirmedBookingCount: confirmedBookingCount.total,
        completedBookingCount: completedBookingCount.total,
        cancelledBookingCount: cancelledBookingCount.total,

        userCount: userCount.total,

        contactCount: contactCount.total,
        newContactCount: newContactCount.total,

        revenueCompleted: revenueCompleted.total,
        revenuePaid: revenuePaid.total
      },

      recentBookings,
      newContacts,
      attentionVillas,
      monthlyRevenue,
      bookingStatusStats: bookingStatusStats.map(row => ({status:row.display_status,total:row.total}))
    });
  } catch (error) {
    console.error("Lỗi tải dashboard:", error);
    res.status(500).send("Lỗi tải dashboard");
  }
};
// ==========================
// QUẢN LÝ VILLA
// ==========================

exports.listVillas = async (req, res) => {
  try {
    const [villas] = await db.query(`
        SELECT 
          v.*,
          vt.name AS type_name,
          (
            SELECT vi.image_url
            FROM villa_images vi
            WHERE vi.villa_id = v.id
              AND vi.is_main = 1
            LIMIT 1
          ) AS main_image,
          (
            SELECT GROUP_CONCAT(vi.image_url ORDER BY vi.is_main DESC, vi.id ASC SEPARATOR '||')
            FROM villa_images vi
            WHERE vi.villa_id = v.id
          ) AS gallery_images
        FROM villas v
        LEFT JOIN villa_types vt ON v.type_id = vt.id
        WHERE v.deleted_at IS NULL
        ORDER BY v.id DESC
      `);

    const [types] = await db.query(`
      SELECT id, name
      FROM villa_types
      ORDER BY name ASC
    `);

    res.render("admin/villas", {
      title: "Quản lý villa",
      activePage: "villas",
      villas,
      types
    });
  } catch (error) {
    console.error("Lỗi lấy danh sách villa:", error);
    res.status(500).send("Lỗi lấy danh sách villa");
  }
};
exports.showAddVilla = async (req, res) => {
  try {
    const [types] = await db.query("SELECT * FROM villa_types");

    res.render("admin/villa-form", {
      title: "Thêm villa",
      villa: null,
      types,
      action: "/admin/villas/add"
    });
  } catch (error) {
    console.error(error);
    res.status(500).send("Lỗi mở form thêm villa");
  }
};

function validCapacity(value) {
  const capacity = Number(value);
  return (typeof value === "string" || typeof value === "number") &&
    Number.isInteger(capacity) && capacity >= 1 && capacity <= 65535;
}

function villaRate(value, optional = false) {
  const input = typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
  if (optional && (value == null || (typeof value === "string" && !input))) return null;
  if (!/^(?:\d+(?:[.,]\d{1,2})?|\d{1,3}(?:\.\d{3})+,\d{1,2})$/.test(input)) return NaN;
  const amount = Number(input.includes(",") ? input.replace(/\./g, "").replace(",", ".") : input);
  return amount <= 999999999999.99 ? amount : NaN;
}

async function villaFormError(req, res, status, field, message) {
  // Multer has already written this request's files, but no villa change was accepted.
  await Promise.all(Object.values(req.files || {}).flat().map(file => unlink(file.path)));
  if (req.get("Accept") === "application/json") return res.status(status).json({ field, message });
  const id = req.params.id;
  const [rows] = id ? await db.query("SELECT * FROM villas WHERE id=?", [id]) : [[]];
  const [types] = await db.query("SELECT * FROM villa_types");
  return res.status(status).render("admin/villa-form", {
    title: id ? "Sửa villa" : "Thêm villa", types, villa: { ...rows[0], ...req.body },
    action: id ? `/admin/villas/edit/${id}` : "/admin/villas/add", formError: message
  });
}

function invalidVillaRate(req, res, field) {
  const label = field === "weekend_price" ? "Giá cuối tuần" : "Giá mỗi đêm";
  return villaFormError(req, res, 400, field, label + " phải từ 0 đến 999.999.999.999,99 và có tối đa hai chữ số thập phân.");
}

exports.addVilla = async (req, res) => {
  try {
    const {
      type_id,
      name,
      slug,
      location,
      address,
      price_per_night,
      weekend_price,
      max_guests,
      bedrooms,
      bathrooms,
      area,
      description,
      rules,
      status
    } = req.body;

    const rate = villaRate(price_per_night);
    const weekend = villaRate(weekend_price, true);
    if (Number.isNaN(rate)) return invalidVillaRate(req, res, "price_per_night");
    if (Number.isNaN(weekend)) return invalidVillaRate(req, res, "weekend_price");
    if (!validCapacity(max_guests)) return villaFormError(req, res, 400, "max_guests", "Sức chứa phải là số nguyên từ 1 đến 65.535 khách.");
    const [villaResult] = await db.query(`
        INSERT INTO villas (
          type_id, name, slug, location, address,
          price_per_night, weekend_price, max_guests,
          bedrooms, bathrooms, area, description, rules, status, is_featured
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        type_id || null,
        name,
        slug || null,
        location || null,
        address || null,
        rate,
        weekend,
        Number(max_guests),
        bedrooms || 1,
        bathrooms || 1,
        area || null,
        description || null,
        rules || null,
        status || "available",
        Number(req.body.is_featured) === 1 ? 1 : 0
      ]);

      const villaId = villaResult.insertId;

      if (req.files && req.files.main_image && req.files.main_image.length > 0) {
        const mainImageUrl = `/assets/images/villas/${req.files.main_image[0].filename}`;

        await db.query(
          `
          INSERT INTO villa_images (villa_id, image_url, is_main)
          VALUES (?, ?, 1)
          `,
          [villaId, mainImageUrl]
        );
      }

      if (req.files && req.files.gallery_images && req.files.gallery_images.length > 0) {
        for (const file of req.files.gallery_images) {
          const imageUrl = `/assets/images/villas/${file.filename}`;

          await db.query(
            `
            INSERT INTO villa_images (villa_id, image_url, is_main)
            VALUES (?, ?, 0)
            `,
            [villaId, imageUrl]
          );
        }
      }

    res.redirect("/admin/villas");
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY" && /slug/i.test(error.sqlMessage)) {
      return villaFormError(req, res, 409, "slug", "Slug đã được dùng cho villa khác. Vui lòng chọn slug mới.");
    }
    console.error(error);
    res.status(500).send("Lỗi thêm villa");
  }
};

exports.showEditVilla = async (req, res) => {
  try {
    const { id } = req.params;

    const [villas] = await db.query("SELECT * FROM villas WHERE id = ?", [id]);
    const [types] = await db.query("SELECT * FROM villa_types");

    if (villas.length === 0) {
      return res.status(404).send("Không tìm thấy villa");
    }

    res.render("admin/villa-form", {
      title: "Sửa villa",
      villa: villas[0],
      types,
      action: `/admin/villas/edit/${id}`
    });
  } catch (error) {
    console.error(error);
    res.status(500).send("Lỗi mở form sửa villa");
  }
};

exports.updateVilla = async (req, res) => {
  try {
    const { id } = req.params;

    const body = req.body || {};

    const {
      type_id,
      name,
      slug,
      location,
      address,
      price_per_night,
      weekend_price,
      max_guests,
      bedrooms,
      bathrooms,
      area,
      description,
      rules,
      status,
      is_featured
    } = body;

    const rate = villaRate(price_per_night);
    const weekend = villaRate(weekend_price, true);
    if (Number.isNaN(rate)) return invalidVillaRate(req, res, "price_per_night");
    if (Number.isNaN(weekend)) return invalidVillaRate(req, res, "weekend_price");
    if (!validCapacity(max_guests)) return villaFormError(req, res, 400, "max_guests", "Sức chứa phải là số nguyên từ 1 đến 65.535 khách.");
    if (!name) {
      return res.status(400).send("Thiếu dữ liệu tên villa. Kiểm tra lại form gửi lên.");
    }

    // Xử lý số an toàn:
    // - 122200.00 giữ nguyên thành 122200.00
    // - 122200,00 đổi thành 122200.00
    // - 1.222.000,00 đổi thành 1222000.00
    const parseNumber = (value, defaultValue = 0) => {
      if (value === undefined || value === null || value === "") {
        return defaultValue;
      }

      let str = String(value).trim();

      if (str.includes(",") && str.includes(".")) {
        str = str.replace(/\./g, "").replace(",", ".");
      } else if (str.includes(",")) {
        str = str.replace(",", ".");
      }

      const number = Number(str);

      return isNaN(number) ? defaultValue : number;
    };

    await db.query(
      `
      UPDATE villas
      SET 
        type_id = ?,
        name = ?,
        slug = ?,
        location = IF(?, ?, location),
        address = IF(?, ?, address),
        price_per_night = ?,
        weekend_price = ?,
        max_guests = ?,
        bedrooms = ?,
        bathrooms = ?,
        area = ?,
        description = ?,
        rules = ?,
        status = ?,
        is_featured = ?
      WHERE id = ?
      `,
      [
        type_id || null,
        name,
        slug || null,
        location !== undefined, location || null,
        address !== undefined, address || null,
        rate,
        weekend,
        Number(max_guests),
        parseInt(bedrooms || 1),
        parseInt(bathrooms || 1),
        parseNumber(area, 0),
        description || null,
        rules || null,
        status || "available",
        is_featured || 0,
        id
      ]
    );

    if (req.files && req.files.main_image && req.files.main_image.length > 0) {
      const imageUrl = `/assets/images/villas/${req.files.main_image[0].filename}`;

      await db.query(
        `
        UPDATE villa_images
        SET is_main = 0
        WHERE villa_id = ?
        `,
        [id]
      );

      await db.query(
        `
        INSERT INTO villa_images (villa_id, image_url, is_main)
        VALUES (?, ?, 1)
        `,
        [id, imageUrl]
      );
    }

    if (req.files && req.files.gallery_images && req.files.gallery_images.length > 0) {
      for (const file of req.files.gallery_images) {
        const imageUrl = `/assets/images/villas/${file.filename}`;

        await db.query(
          `
          INSERT INTO villa_images (villa_id, image_url, is_main)
          VALUES (?, ?, 0)
          `,
          [id, imageUrl]
        );
      }
    }

    if (req.get("Accept") === "application/json") return res.json({ redirect: "/admin/villas" });
    res.redirect("/admin/villas");
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY" && /slug/i.test(error.sqlMessage)) {
      return villaFormError(req, res, 409, "slug", "Slug đã được dùng cho villa khác. Vui lòng chọn slug mới.");
    }
    console.error("Lỗi cập nhật villa:", error);
    res.status(500).send("Lỗi cập nhật villa");
  }
};
exports.deleteVilla = async (req, res) => {
  try {
    const { id } = req.params;

    await db.query("UPDATE villas SET deleted_at=NOW(),status=\'unavailable\' WHERE id=? AND deleted_at IS NULL", [id]);

    res.redirect("/admin/villas");
  } catch (error) {
    console.error(error);
    res.status(500).send("Lỗi ngừng kinh doanh villa.");
  }
};

// ==========================
// QUẢN LÝ ĐẶT PHÒNG
// ==========================

exports.listBookings = async (req, res) => {
  try {
    const [bookings] = await db.query(`
        SELECT 
          b.*, ${booking.effectiveStatus} AS display_status, ${booking.effectivePayment} AS display_payment_status,
          DATE_FORMAT(b.check_out,\'%Y-%m-%d\') AS departure,
          h.villa_name, h.villa_location, h.villa_address, h.price_per_night, h.weekend_price,
          h.max_guests, h.bedrooms, h.bathrooms, h.area, h.villa_description, h.villa_rules,
          h.villa_status, h.villa_type_name, h.villa_image
        FROM bookings b
        LEFT JOIN booking_villa_history h ON h.booking_id = b.id
        ORDER BY b.id DESC
      `);

    res.render("admin/bookings", {
      title: "Quản lý đặt phòng",
      activePage: "bookings",
      bookings: bookings.map(row => ({...row,status:row.display_status,payment_status:row.display_payment_status})),
      today: booking.today()
    });
  } catch (error) {
    console.error(error);
    res.status(500).send("Lỗi lấy danh sách đặt phòng");
  }
};

exports.deleteBooking = (req, res) => {
  res.status(409).send("Đơn được giữ để đối soát. Vui lòng sử dụng chức năng hủy đơn.");
};

// ==========================
// QUẢN LÝ LIÊN HỆ
// ==========================

exports.listContacts = async (req, res) => {
  try {
    const [contacts] = await db.query(`
      SELECT *
      FROM contacts
      ORDER BY id DESC
    `);

    res.render("admin/contacts", {
      title: "Quản lý liên hệ",
      contacts
    });
  } catch (error) {
    console.error(error);
    res.status(500).send("Lỗi lấy danh sách liên hệ");
  }
};

exports.markContactRead = async (req, res) => {
  try {
    await db.query(
      "UPDATE contacts SET status = 'done' WHERE id = ?",
      [req.params.id]
    );

    res.redirect("/admin/contacts");
  } catch (error) {
    console.error(error);
    res.status(500).send("Lỗi cập nhật liên hệ");
  }
};

exports.deleteContact = async (req, res) => {
  try {
    await db.query("DELETE FROM contacts WHERE id = ?", [req.params.id]);

    res.redirect("/admin/contacts");
  } catch (error) {
    console.error(error);
    res.status(500).send("Lỗi xóa liên hệ");
  }
};

// ==========================
// QUẢN LÝ NGƯỜI DÙNG
// ==========================

exports.listUsers = async (req, res) => {
  try {
    const [users] = await db.query(`
      SELECT id, full_name, email, phone, role, status, created_at
      FROM users
      ORDER BY id DESC
    `);

    res.render("admin/users", {
      title: "Quản lý người dùng",
      users
    });
  } catch (error) {
    console.error(error);
    res.status(500).send("Lỗi lấy danh sách người dùng");
  }
};

exports.lockUser = async (req, res) => {
  const id = Number(req.params.id);
  if (id === req.session.user.id) return res.status(409).send("Bạn không thể khóa tài khoản đang đăng nhập.");
  await booking.transaction(async c => {
    const [admins] = await c.query("SELECT id FROM users WHERE role='admin' AND status='active' ORDER BY id FOR UPDATE");
    if (!admins.some(admin => admin.id === req.session.user.id)) {
      throw Object.assign(new Error("Tài khoản quản trị không còn hoạt động."), {status:403});
    }
    if (admins.length === 1 && admins[0].id === id) {
      throw Object.assign(new Error("Cần giữ ít nhất một quản trị viên hoạt động."), {status:409});
    }
    await c.query("UPDATE users SET status='locked' WHERE id=?", [id]);
  });
  res.redirect("/admin/users");
};

exports.unlockUser = async (req, res) => {
  try {
    await db.query(
      "UPDATE users SET status = 'active' WHERE id = ?",
      [req.params.id]
    );

    res.redirect("/admin/users");
  } catch (error) {
    console.error(error);
    res.status(500).send("Lỗi mở khóa người dùng");
  }
};
exports.getVillasApi = async (req, res) => {
  try {
    const [villas] = await db.query(`
        SELECT 
          v.*,
          vt.name AS type_name,
          (
            SELECT vi.image_url
            FROM villa_images vi
            WHERE vi.villa_id = v.id
              AND vi.is_main = 1
            LIMIT 1
          ) AS main_image,
          (
            SELECT GROUP_CONCAT(vi.image_url ORDER BY vi.is_main DESC, vi.id ASC SEPARATOR '||')
            FROM villa_images vi
            WHERE vi.villa_id = v.id
          ) AS gallery_images
        FROM villas v
        LEFT JOIN villa_types vt ON v.type_id = vt.id
        WHERE v.deleted_at IS NULL
        ORDER BY v.id DESC
      `);
    res.json({
      success: true,
      villas
    });
  } catch (error) {
    console.error("Lỗi API lấy danh sách villa:", error);

    res.status(500).json({
      success: false,
      message: "Lỗi lấy dữ liệu villa"
    });
  }
};
exports.listMessages = async (req, res) => {
  try {
    const [conversations] = await db.query(
      `
      SELECT
        c.id,
        c.user_id,
        c.guest_name,
        c.guest_email,
        c.guest_phone,
        c.status,
        c.created_at,
        c.updated_at,
        u.full_name AS user_name,
        u.email AS user_email,
        (
          SELECT cm.message
          FROM conversation_messages cm
          WHERE cm.conversation_id = c.id
          ORDER BY cm.created_at DESC, cm.id DESC
          LIMIT 1
        ) AS last_message,
        (
          SELECT COUNT(*)
          FROM conversation_messages cm
          WHERE cm.conversation_id = c.id
            AND cm.sender_type = 'customer'
            AND cm.is_read = 0
        ) AS unread_count
      FROM conversations c
      LEFT JOIN users u ON c.user_id = u.id
      ORDER BY 
        unread_count DESC,
        c.updated_at DESC
      `
    );

    res.render("admin/messages", {
      title: "Hộp thư tư vấn",
      activePage: "messages",
      conversations
    });
  } catch (error) {
    console.error("Lỗi tải hộp thư tư vấn:", error);
    res.status(500).send("Lỗi tải hộp thư tư vấn");
  }
};

exports.getConversationMessages = async (req, res) => {
  try {
    const { id } = req.params;

    const [messages] = await db.query(
      `
      SELECT id, sender_type, message, is_read, created_at
      FROM conversation_messages
      WHERE conversation_id = ?
      ORDER BY created_at ASC, id ASC
      `,
      [id]
    );

    if (req.query.preview !== "1") {
      await markMessagesRead(id, messages.map(message => message.id));
    }

    res.json({
      success: true,
      messages
    });
  } catch (error) {
    console.error("Lỗi lấy chi tiết hội thoại:", error);
    res.status(500).json({
      success: false,
      message: "Lỗi lấy tin nhắn"
    });
  }
};

async function markMessagesRead(conversationId, ids) {
  if (!ids.length) return;
  await db.query(`UPDATE conversation_messages SET is_read=1
    WHERE conversation_id=? AND sender_type='customer' AND is_read=0 AND id IN (?)`, [conversationId, ids]);
}

exports.readConversation = async (req, res) => {
  const ids = req.body.ids;
  if (!Array.isArray(ids) || !ids.every(id => Number.isSafeInteger(id) && id > 0)) {
    return res.sendStatus(400);
  }
  await markMessagesRead(req.params.id, ids);
  res.sendStatus(204);
};

exports.replyConversation = async (req, res) => {
  try {
    const { id } = req.params;
    const { message } = req.body;

    if (!message || !message.trim()) {
      return res.status(400).json({
        success: false,
        message: "Nội dung trả lời không được để trống"
      });
    }

    const [sent] = await db.query(
      `
      INSERT INTO conversation_messages
        (conversation_id, sender_type, message, is_read, created_at)
      VALUES
        (?, 'admin', ?, 0, NOW())
      `,
      [id, message.trim()]
    );

    await db.query(
      `
      UPDATE conversations
      SET updated_at = NOW()
      WHERE id = ?
      `,
      [id]
    );

    res.json({
      success: true,
      messageId: sent.insertId,
      message: "Đã gửi phản hồi"
    });
  } catch (error) {
    console.error("Lỗi gửi phản hồi:", error);
    res.status(500).json({
      success: false,
      message: "Lỗi gửi phản hồi"
    });
  }
};
exports.suggestAiReply = async (req, res) => {
  try {
    const { id } = req.params;

    const [latestMessages] = await db.query(
      `
      SELECT message
      FROM conversation_messages
      WHERE conversation_id = ?
        AND sender_type = 'customer'
      ORDER BY created_at DESC, id DESC
      LIMIT 1
      `,
      [id]
    );

    if (latestMessages.length === 0) {
      return res.json({
        success: true,
        suggestion: "Xin chào anh/chị, VillaStay có thể hỗ trợ gì thêm cho anh/chị ạ?"
      });
    }

    const suggestion = await buildVillaAiReply(latestMessages[0].message);

    res.json({
      success: true,
      suggestion
    });
  } catch (error) {
    console.error("Lỗi gợi ý phản hồi AI:", error);

    res.status(500).json({
      success: false,
      message: "Lỗi tạo gợi ý phản hồi"
    });
  }
};
