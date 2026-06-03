const express = require("express");
const router = express.Router();
const productosController = require("../controllers/productos.controller");

router.get("/", productosController.index);
router.get("/:id", productosController.show);

module.exports = router;
