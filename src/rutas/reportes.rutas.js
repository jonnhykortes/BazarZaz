const express = require("express");
const router = express.Router();
const reportesController = require("../controllers/reportes.controller");
const { isAdmin } = require("../middlewares/auth");

router.get("/", isAdmin, reportesController.index);
router.get("/usuarios", isAdmin, reportesController.usuarios);
router.get("/productos", isAdmin, reportesController.productos);
router.get("/pedidos", isAdmin, reportesController.pedidos);
router.get("/ventas", isAdmin, reportesController.ventas);

module.exports = router;
