const db = require("../config/db");
const { captureVillaDetails } = require("../config/booking-history");
const { randomUUID } = require("node:crypto");
const effectiveStatus = "CASE WHEN b.status='pending' AND b.payment_status IN ('unpaid','not_required') AND b.created_at <= NOW() - INTERVAL 24 HOUR THEN 'expired' ELSE b.status END";
// Resolve historical zero-value orders without rewriting their records.
const effectivePayment = `CASE WHEN b.total_price=0 AND b.payment_status<>'refunded'
  AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.booking_id=b.id AND p.status='paid' AND p.amount>0)
  THEN 'not_required' ELSE b.payment_status END`;
const pricing = require("../../public/assets/js/stay-pricing");
function reject(status, message) { throw Object.assign(new Error(message), { status }); }

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(time) && new Date(time).toISOString().slice(0,10) === value;
}
function validStay(start, end) {
  return validDate(start) && validDate(end) && end > start;
}
function today() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());
}
function priceForStay(villa, start, end) {
  const { total } = pricing.quote(villa, start, end);
  if (total === null) reject(422, "Tổng tiền vượt giới hạn cho một đơn. Vui lòng chọn kỳ ở ngắn hơn hoặc liên hệ để được tư vấn.");
  return total;
}

async function transaction(work) {
  const c = await db.getConnection();
  try {
    await c.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
    await c.beginTransaction();
    const value = await work(c);
    await c.commit();
    return value;
  } catch (error) {
    await c.rollback();
    throw error;
  } finally { c.release(); }
}
async function lockVilla(c, id, existingReservation = false) {
  const [[villa]] = await c.query("SELECT * FROM villas WHERE id=? FOR UPDATE", [id]);
  const honoringArchivedReservation = existingReservation && villa?.deleted_at;
  if (!villa || (!honoringArchivedReservation && (villa.deleted_at || villa.status !== "available"))) {
    reject(409, "Villa hiện không nhận đặt phòng.");
  }
  return villa;
}
async function isAvailable(c, villa, start, end, includePending = true, exclude = 0) {
  const statuses = includePending ? ["pending","confirmed","completed"] : ["confirmed","completed"];
  const [[conflict]] = await c.query(`SELECT id FROM bookings b WHERE villa_id=? AND id<>? AND ${effectiveStatus} IN (?) AND check_in < ? AND check_out > ? LIMIT 1`, [villa, exclude, statuses, end, start]);
  return !conflict;
}
async function checkCalendar(c, villa, start, end, includePending, exclude = 0) {
  if (!await isAvailable(c, villa, start, end, includePending, exclude)) reject(409, "Villa đã có đơn trong khoảng ngày này. Vui lòng chọn ngày khác.");
}

exports.effectiveStatus = effectiveStatus;
exports.effectivePayment = effectivePayment;
exports.stayNights = pricing.stayNights;
exports.quote = pricing.quote;
exports.isAvailable = isAvailable;
exports.transaction = transaction;
exports.validStay = validStay;
exports.today = today;
exports.priceForStay = priceForStay;
exports.showReview = (req, res) => {
  const review = req.session.bookingReviews?.find(item => item.id === req.params.id);
  if (!review) return res.redirect("/villas");
  res.set("Cache-Control", "no-store").render("pages/booking-price", { ...review, activePage: "villas" });
};
exports.create = async (req, res) => {
  const b = req.body;
  const guests = Number(b.guests);
  const name = String(b.customer_name || "").trim();
  const email = String(b.customer_email || "").trim();
  const phone = String(b.customer_phone || "").trim();
  if (!Number.isSafeInteger(Number(b.villa_id)) || Number(b.villa_id)<1 || !name || name.length>150 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length>254 || !phone || phone.length>30 ||
      !Number.isSafeInteger(guests) || guests<1 || !validStay(b.check_in,b.check_out) || b.check_in<today() ||
      !["cash","bank_transfer","momo"].includes(b.payment_method || "cash")) reject(400,"Vui lòng kiểm tra thông tin khách, phương thức thanh toán và ngày lưu trú.");
  const code = "VS-" + randomUUID();
  const review = await transaction(async c => {
    const villa = await lockVilla(c,b.villa_id);
    if (guests>villa.max_guests) reject(400,"Số khách vượt sức chứa của villa.");
    await checkCalendar(c,villa.id,b.check_in,b.check_out,true);
    const total = priceForStay(villa,b.check_in,b.check_out);
    const quoted = typeof b.total_price === "string" && /^\d+(?:\.\d{1,2})?$/.test(b.total_price)
      ? Number(b.total_price) : null;
    if (quoted !== total) {
      return { villa: { id:villa.id, name:villa.name }, quoted, total, form: { villa_id: villa.id, customer_name: name,
        customer_email: email, customer_phone: phone, check_in: b.check_in, check_out: b.check_out,
        guests, payment_method: b.payment_method || "cash", note: b.note || "" } };
    }
    const [result] = await c.query("INSERT INTO bookings (booking_code,user_id,villa_id,customer_name,customer_email,customer_phone,check_in,check_out,guests,total_price,payment_method,note,payment_status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
      [code,req.session.user?.id || null,villa.id,name,email,phone,b.check_in,b.check_out,guests,total,b.payment_method || "cash",b.note || null,total === 0 ? "not_required" : "unpaid"]);
    await captureVillaDetails(c, result.insertId);
  });
  const reviews = (req.session.bookingReviews || []).filter(item => item.id !== b.review_id);
  if (review) {
    review.id = randomUUID();
    req.session.bookingReviews = [...reviews.slice(-9), review];
    return res.status(409).set("Cache-Control", "no-store").render("pages/booking-price", { ...review, activePage: "villas" });
  }
  if (b.review_id) req.session.bookingReviews = reviews;
  req.session.bookingCode = code;
  res.redirect("/villas?booking_success=1");
};

exports.transition = (action, customer = false) => async (req,res) => {
  const id = req.params.id;
  await transaction(async c => {
    // Creation and confirmation serialize on the same villa before locking the booking.
    let villa;
    if (action === "confirmed") {
      const [[ref]] = await c.query("SELECT villa_id FROM bookings WHERE id=?", [id]);
      if (!ref) reject(404,"Không tìm thấy đơn.");
      villa = await lockVilla(c,ref.villa_id,true);
    }
    const owner = customer ? " AND b.user_id=?" : "";
    const params = customer ? [id, req.session.user.id] : [id];
    const [[b]] = await c.query(`SELECT b.*, ${effectiveStatus} AS effective_status, ${effectivePayment} AS effective_payment,
      DATE_FORMAT(check_in,'%Y-%m-%d') AS arrival, DATE_FORMAT(check_out,'%Y-%m-%d') AS departure
      FROM bookings b WHERE b.id=? ${owner} FOR UPDATE`, params);
    if (!b) reject(404,"Không tìm thấy đơn.");
    if (b.effective_status === "expired") reject(409, "Đơn chờ duyệt đã hết thời hạn giữ chỗ 24 giờ.");
    if (action === "refunded") {
      if (b.status !== "cancelled") reject(409, "Chỉ hoàn tiền cho đơn đã hủy.");
      if (b.effective_payment === "not_required") {
        if (b.payment_status !== "not_required") await c.query("UPDATE bookings SET payment_status='not_required' WHERE id=?", [id]);
        return;
      }
      if (b.payment_status === "refunded") return;
      const [[ledger]] = await c.query(`SELECT COALESCE(SUM(CASE WHEN status='paid' THEN amount
        WHEN status='refunded' THEN -amount ELSE 0 END),0) AS balance FROM payments WHERE booking_id=?`,[id]);
      if (Number(ledger.balance) <= 0) reject(409, "Chưa có khoản thu để xác nhận hoàn tiền.");
      await c.query("INSERT INTO payments (booking_id,amount,status,paid_at) VALUES (?,?,'refunded',NOW())",[id,ledger.balance]);
      await c.query("UPDATE bookings SET payment_status='refunded' WHERE id=?",[id]);
      return;
    }
    if (action === "paid") {
      if (!["confirmed","completed"].includes(b.status)) reject(409,"Cần duyệt đơn trước khi ghi nhận thanh toán.");
      if (b.effective_payment === "not_required" || b.payment_status === "paid") return;
      const [[paid]] = await c.query("SELECT COALESCE(SUM(amount),0) AS total FROM payments WHERE booking_id=? AND status='paid'",[id]);
      const balance = Math.round((Number(b.total_price)-Number(paid.total))*100)/100;
      if (balance>0) await c.query("INSERT INTO payments (booking_id,amount,status,paid_at) VALUES (?,?,'paid',NOW())",[id,balance]);
      await c.query("UPDATE bookings SET payment_status='paid' WHERE id=?",[id]);
      return;
    }
    if (b.status === action) return;
    if (action === "completed" && b.departure > today()) reject(409,"Chỉ hoàn tất đơn từ ngày trả phòng.");
    if (customer && b.arrival <= today()) reject(409,"Vui lòng liên hệ nhân viên để hủy từ ngày nhận phòng.");
    const allowed = { confirmed:["pending"], completed:["confirmed"], cancelled:["pending","confirmed"] };
    if (!allowed[action].includes(b.status)) reject(409,"Chuyển trạng thái đơn không hợp lệ.");
    if (action === "confirmed") {
      if (!validStay(b.arrival,b.departure) || b.departure<=today() || !b.guests || b.guests>villa.max_guests) reject(409,"Kiểm tra lại lịch hoặc số khách trước khi duyệt.");
      await checkCalendar(c,villa.id,b.arrival,b.departure,false,b.id);
    }
    if (action === "cancelled") {
      const [[ledger]] = await c.query("SELECT COALESCE(SUM(amount),0) AS collected FROM payments WHERE booking_id=? AND status='paid'",[id]);
      const payment = Number(ledger.collected) > 0 || b.effective_payment === "paid" ? "refund_pending" : b.effective_payment;
      await c.query("UPDATE bookings SET status='cancelled',payment_status=? WHERE id=?",[payment,id]);
    } else {
      await c.query("UPDATE bookings SET status=? WHERE id=?",[action,id]);
    }
  });
  res.redirect(customer ? "/my-bookings" : "/admin/bookings");
};
