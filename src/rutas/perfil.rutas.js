const express = require("express");
const router = express.Router();
const perfilController = require("../controllers/perfil.controller");
const { isAuth } = require("../middlewares/auth");

router.get("/", isAuth, perfilController.show);
router.post("/cambiar-password", isAuth, perfilController.cambiarPassword);
router.post("/foto", isAuth, perfilController.subirFoto);
router.delete("/foto", isAuth, perfilController.eliminarFoto);
router.post("/face-descriptor", isAuth, perfilController.guardarFaceDescriptor);
router.post("/voice-descriptor", isAuth, perfilController.guardarVoiceDescriptor);
router.post("/toggle-voz", isAuth, perfilController.toggleVoz);
router.post("/toggle-facial", isAuth, perfilController.toggleFacial);
router.post("/eliminar-voz", isAuth, perfilController.eliminarVoz);
router.post("/eliminar-facial", isAuth, perfilController.eliminarFacial);
router.post("/voz-phrase", isAuth, perfilController.setVozPhrase);

module.exports = router;