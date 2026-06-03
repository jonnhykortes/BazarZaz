const express = require("express");
const router = express.Router();
const authController = require("../controllers/auth.controller");

router.get("/login", authController.showLogin);
router.post("/login", authController.login);
router.post("/login-facial", authController.loginFacial);
router.post("/login-voz", authController.loginVoz);
router.get("/voz-phrase", authController.getVozPhrase);
router.get("/register", authController.showRegister);
router.post("/register", authController.register);
router.get("/logout", authController.logout);

module.exports = router;
