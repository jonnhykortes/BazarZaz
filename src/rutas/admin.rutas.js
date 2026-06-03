const express = require("express");
const router = express.Router();
const adminController = require("../controllers/admin.controller");
const { isAdmin } = require("../middlewares/auth");
const upload = require("../middlewares/upload");

router.use(isAdmin);

router.get("/", adminController.dashboard);

router.get("/usuarios", adminController.usuarios);
router.get("/usuarios/form/:id", adminController.usuarioForm);
router.post("/usuarios/save/:id", adminController.usuarioSave);
router.post("/usuarios/delete/:id", adminController.usuarioDelete);
router.post("/usuarios/change-password/:id", adminController.changePassword);

router.get("/productos", adminController.productos);
router.get("/productos/form/:id", adminController.productoForm);
router.post("/productos/save/:id", upload.single("imagen"), adminController.productoSave);
router.post("/productos/delete/:id", adminController.productoDelete);

router.get("/pedidos", adminController.pedidos);
router.post("/pedidos/update/:id", adminController.updateOrderStatus);

module.exports = router;
