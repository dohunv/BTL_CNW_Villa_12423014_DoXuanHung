const { Store } = require("express-session");
const db = require("./db");

class SessionStore extends Store {
  constructor() {
    super();
    const cleanup = setInterval(() => {
      db.query("DELETE FROM web_sessions WHERE expires_at <= NOW()")
        .catch(error => console.error("Lỗi dọn phiên:", error.code));
    }, 60 * 60 * 1000);
    cleanup.unref();
  }

  get(id, done) {
    db.query("SELECT payload FROM web_sessions WHERE id = ? AND expires_at > NOW()", [id])
      .then(([[row]]) => row ? JSON.parse(row.payload) : null)
      .then(session => done(null, session), done);
  }

  set(id, session, done) {
    db.query("INSERT INTO web_sessions (id, payload, expires_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE payload = VALUES(payload), expires_at = VALUES(expires_at)",
      [id, JSON.stringify(session), new Date(session.cookie.expires)])
      .then(() => done?.(), error => done?.(error));
  }

  destroy(id, done) {
    db.query("DELETE FROM web_sessions WHERE id = ?", [id]).then(() => done?.(), error => done?.(error));
  }
}
module.exports = SessionStore;
