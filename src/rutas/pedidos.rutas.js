const express = require("express");
const router = express.Router();
const pedidosController = require("../controllers/pedidos.controller");
const { isAuth } = require("../middlewares/auth");

router.get("/checkout", isAuth, pedidosController.checkout);
router.post("/checkout", isAuth, pedidosController.placeOrder);
router.get("/historial", isAuth, pedidosController.historial);

module.exports = router;
