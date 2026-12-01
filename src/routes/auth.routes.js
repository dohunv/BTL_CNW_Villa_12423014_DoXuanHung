const express = require("express");
const passport = require("passport");
const router = express.Router();
const authController = require("../controllers/auth.controller");

router.get("/register", (req,res) => res.render("pages/register", {error:null}));
router.post("/register", authController.register);
router.post("/login", authController.login);
router.get("/logout", authController.logout);

router.get(
  "/auth/google",
  passport.authenticate("google", {
    scope: ["profile", "email"]
  })
);

router.get(
  "/auth/google/callback",
  passport.authenticate("google", {
    failureRedirect: "/"
  }),
  (req, res) => {
    req.session.user = {
      id: req.user.id,
      full_name: req.user.full_name,
      email: req.user.email,
      role: req.user.role,
      avatar: req.user.avatar || null,
      provider: req.user.provider || "google"
    };

    if (req.user.role === "admin") {
      return res.redirect("/admin");
    }
    res.redirect("/");
  }
);

module.exports = router;
