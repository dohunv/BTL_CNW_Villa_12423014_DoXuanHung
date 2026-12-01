const path = require("path");
const dotenv = require("dotenv");

const envPath = path.resolve(__dirname, "../../.env");

dotenv.config({
  path: envPath
});

const passport = require("passport");
const GoogleStrategy = require("passport-google-oauth20").Strategy;
const db = require("./db");
passport.serializeUser((user, done) => {
  done(null, user);
});

passport.deserializeUser((user, done) => {
  done(null, user);
});

const googleClientID = process.env.GOOGLE_CLIENT_ID;
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET;
const googleCallbackURL = process.env.GOOGLE_CALLBACK_URL;

if (!googleClientID) {
  throw new Error("Thiếu GOOGLE_CLIENT_ID. Kiểm tra lại file .env có nằm ở thư mục gốc villa-booking không.");
}

if (!googleClientSecret) {
  throw new Error("Thiếu GOOGLE_CLIENT_SECRET. Kiểm tra lại file .env.");
}

passport.use(
  new GoogleStrategy(
    {
      state: true,
      clientID: googleClientID,
      clientSecret: googleClientSecret,
      callbackURL: googleCallbackURL
    },
    async (accessToken, refreshToken, profile, done) => {
      try {
        const googleId = profile.id;
        const email =
          profile.emails && profile.emails[0]
            ? profile.emails[0].value
            : null;

        const fullName = profile.displayName;

        const avatar =
          profile.photos && profile.photos[0]
            ? profile.photos[0].value
            : null;

        if (!email || profile._json?.email_verified !== true) {
          return done(null, false);
        }

        const [existingUsers] = await db.query(
          "SELECT * FROM users WHERE google_id = ? OR email = ? LIMIT 1",
          [googleId, email]
        );

        let user;

        if (existingUsers.length > 0) {
          user = existingUsers[0];
          if (user.status !== "active" || (user.google_id && user.google_id !== googleId) || (user.role === "admin" && user.google_id !== googleId)) return done(null, false);

          await db.query(
            `
            UPDATE users
            SET google_id = ?, avatar = ?, provider = 'google'
            WHERE id = ?
            `,
            [googleId, avatar, user.id]
          );

          user.google_id = googleId;
          user.avatar = avatar;
          user.provider = "google";
        } else {
          const [result] = await db.query(
            `
            INSERT INTO users 
            (google_id, full_name, email, password, phone, avatar, provider, role, status)
            VALUES (?, ?, ?, NULL, NULL, ?, 'google', 'customer', 'active')
            `,
            [googleId, fullName, email, avatar]
          );

          const [newUsers] = await db.query(
            "SELECT * FROM users WHERE id = ?",
            [result.insertId]
          );

          user = newUsers[0];
        }

        return done(null, {
          id: user.id,
          full_name: user.full_name,
          email: user.email,
          role: user.role,
          avatar: user.avatar || null,
          provider: user.provider || "google"
        });
      } catch (error) {
        return done(error, null);
      }
    }
  )
);

module.exports = passport;
