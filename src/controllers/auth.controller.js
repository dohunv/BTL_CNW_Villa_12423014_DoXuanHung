const db = require("../config/db");
const { hashPassword, matches } = require("../config/passwords");

function startSession(req, res, next, user) {
  req.session.regenerate(error => {
    if (error) return next(error);
    req.session.user = { id: user.id, full_name: user.full_name, email: user.email, phone: user.phone, avatar: user.avatar, role: user.role };
    req.session.save(error => error ? next(error) : res.redirect(user.role === "admin" ? "/admin" : "/"));
  });
}

exports.login = async (req, res, next) => {
  const email = String(req.body.email || "").trim();
  const [[user]] = await db.query("SELECT * FROM users WHERE email = ? LIMIT 1", [email]);
  if (!user || user.status !== "active" || !(await matches(req.body.password, user.password))) {
    return res.status(401).send("Email hoặc mật khẩu chưa đúng, hoặc tài khoản đã bị khóa.");
  }
  startSession(req, res, next, user);
};

exports.register = async (req, res, next) => {
  const name = String(req.body.full_name || "").trim();
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = req.body.password;
  if (!name || name.length > 150 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      typeof password !== "string" || password.length < 8 || password.length > 128) {
    return res.status(400).render("pages/register", { error: "Điền họ tên, email hợp lệ và mật khẩu từ 8 đến 128 ký tự." });
  }
  try {
    const [result] = await db.query("INSERT INTO users (full_name,email,password) VALUES (?,?,?)", [name,email,await hashPassword(password)]);
    startSession(req, res, next, { id: result.insertId, full_name: name, email, role: "customer" });
  } catch (error) {
    if (error.code !== "ER_DUP_ENTRY") throw error;
    res.status(409).render("pages/register", { error: "Địa chỉ email đã được sử dụng." });
  }
};
exports.logout = (req, res, next) => req.session.destroy(error => error ? next(error) : res.redirect("/"));
