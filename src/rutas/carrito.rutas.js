const express = require("express");
const router = express.Router();
const carritoController = require("../controllers/carrito.controller");
const { isAuth } = require("../middlewares/auth");

router.use(isAuth);

router.get("/", carritoController.index);
router.post("/add/:id", carritoController.add);
router.post("/remove/:id", carritoController.remove);
router.post("/clear", carritoController.clear);
router.post("/update/:id", carritoController.update);

module.exports = router;
