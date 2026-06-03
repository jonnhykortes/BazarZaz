const bcrypt = require("bcrypt");
const path = require("path");
const fs = require("fs");
const Usuario = require("../models/Usuario");

const perfilController = {
  show: async (req, res) => {
    try {
      const user = await Usuario.findById(req.session.usuario.id);
      if (!user) return res.redirect("/auth/login");
      res.render("perfil/index", { usuario: user, mensaje: null });
    } catch (error) {
      console.error("Error al cargar perfil:", error);
      res.redirect("/");
    }
  },

  cambiarPassword: async (req, res) => {
    try {
      const { passwordActual, passwordNueva, confirmPassword } = req.body;
      const user = await Usuario.findById(req.session.usuario.id);
      if (!user) return res.json({ success: false, message: "Usuario no encontrado" });

      const match = await bcrypt.compare(passwordActual, user.password);
      if (!match) return res.json({ success: false, message: "Contraseña actual incorrecta" });

      if (passwordNueva.length < 8) return res.json({ success: false, message: "Mínimo 8 caracteres" });
      if (passwordNueva !== confirmPassword) return res.json({ success: false, message: "Las contraseñas no coinciden" });

      const consecutivos = ["012", "123", "234", "345", "456", "567", "678", "789", "890"];
      for (const seq of consecutivos) {
        if (passwordNueva.includes(seq)) return res.json({ success: false, message: "No puede contener números consecutivos" });
      }
      if (!/\d/.test(passwordNueva)) return res.json({ success: false, message: "Debe contener al menos un número" });

      const salt = await bcrypt.genSalt(10);
      const hashed = await bcrypt.hash(passwordNueva, salt);
      user.password = hashed;
      await user.save();

      res.json({ success: true, message: "Contraseña actualizada correctamente" });
    } catch (error) {
      console.error("Error al cambiar contraseña:", error);
      res.json({ success: false, message: "Error al cambiar contraseña" });
    }
  },

  guardarFaceDescriptor: async (req, res) => {
    try {
      const { descriptor } = req.body;
      if (!descriptor || !Array.isArray(descriptor) || descriptor.length !== 128) {
        return res.json({ success: false, message: "Descriptor facial inválido" });
      }
      await Usuario.findByIdAndUpdate(req.session.usuario.id, { faceDescriptor: descriptor, faceUpdatedAt: new Date() });
      req.session.usuario.faceDescriptor = descriptor;
      res.json({ success: true, message: "Rostro registrado para inicio facial ✅" });
    } catch (error) {
      console.error("Error guardar descriptor facial:", error);
      res.json({ success: false, message: "Error al guardar descriptor facial" });
    }
  },

  guardarVoiceDescriptor: async (req, res) => {
    try {
      const { descriptor, phrase } = req.body;
      if (!descriptor || !Array.isArray(descriptor) || descriptor.length < 8000) {
        return res.json({ success: false, message: "Descriptor de voz inválido. Graba al menos 1.5 segundos." });
      }
      // Check for constant/silent audio
      let maxAbs = 0;
      for (let i = 0; i < descriptor.length; i++) {
        const abs = Math.abs(descriptor[i]);
        if (abs > maxAbs) maxAbs = abs;
      }
      if (maxAbs < 0.01) {
        return res.json({ success: false, message: "No se detectó voz. Graba con el micrófono cercano." });
      }
      const user = await Usuario.findById(req.session.usuario.id);
      if (!user) return res.json({ success: false, message: "Usuario no encontrado" });
      if (!user.voiceDescriptors || !Array.isArray(user.voiceDescriptors)) user.voiceDescriptors = [];
      user.voiceDescriptors.push(descriptor);
      // Optionally set/update the phrase
      if (phrase && phrase.trim().length >= 10) {
        user.vozPhrase = phrase.trim();
      }
      user.voiceUpdatedAt = new Date();
      await user.save();
      req.session.usuario.voiceDescriptors = user.voiceDescriptors;
      req.session.usuario.vozPhrase = user.vozPhrase;
      const count = user.voiceDescriptors.length;
      const completo = count >= 3;
      res.json({ success: true, message: `Voz registrada ✅ (${count}/3 grabaciones)`, count, completo, phrase: user.vozPhrase || null });
    } catch (error) {
      console.error("Error guardar descriptor voz:", error);
      res.json({ success: false, message: "Error al guardar descriptor de voz" });
    }
  },

  toggleVoz: async (req, res) => {
    try {
      const { activado } = req.body;
      const user = await Usuario.findById(req.session.usuario.id);
      if (!user) return res.json({ success: false, message: "Usuario no encontrado" });
      if (activado) {
        const hasVoice = (user.voiceDescriptors && user.voiceDescriptors.length >= 3) ||
                         (user.voiceDescriptor && user.voiceDescriptor.length >= 1000);
        if (!hasVoice) {
          return res.json({ success: false, message: "No tienes suficientes muestras de voz. Registra al menos 3." });
        }
      }
      user.vozActivado = !!activado;
      await user.save();
      req.session.usuario.vozActivado = user.vozActivado;
      res.json({ success: true, activado: user.vozActivado });
    } catch (error) {
      console.error("Error toggle voz:", error);
      res.json({ success: false, message: "Error al cambiar estado" });
    }
  },

  toggleFacial: async (req, res) => {
    try {
      const { activado } = req.body;
      const user = await Usuario.findById(req.session.usuario.id);
      if (!user) return res.json({ success: false, message: "Usuario no encontrado" });
      if (activado && (!user.faceDescriptor || user.faceDescriptor.length !== 128)) {
        return res.json({ success: false, message: "No tienes rostro registrado. Captura tu rostro primero." });
      }
      user.facialActivado = !!activado;
      await user.save();
      req.session.usuario.facialActivado = user.facialActivado;
      res.json({ success: true, activado: user.facialActivado });
    } catch (error) {
      console.error("Error toggle facial:", error);
      res.json({ success: false, message: "Error al cambiar estado" });
    }
  },

  eliminarVoz: async (req, res) => {
    try {
      await Usuario.findByIdAndUpdate(req.session.usuario.id, {
        $unset: { voiceDescriptors: "", voiceDescriptor: "", vozPhrase: "" },
        vozActivado: false,
      });
      req.session.usuario.vozActivado = false;
      req.session.usuario.vozPhrase = undefined;
      res.json({ success: true, message: "Voz eliminada correctamente" });
    } catch (error) {
      console.error("Error eliminar voz:", error);
      res.json({ success: false, message: "Error al eliminar voz" });
    }
  },

  eliminarFacial: async (req, res) => {
    try {
      await Usuario.findByIdAndUpdate(req.session.usuario.id, {
        faceDescriptor: undefined,
        facialActivado: false,
      });
      req.session.usuario.facialActivado = false;
      res.json({ success: true, message: "Rostro eliminado correctamente" });
    } catch (error) {
      console.error("Error eliminar facial:", error);
      res.json({ success: false, message: "Error al eliminar rostro" });
    }
  },

  subirFoto: async (req, res) => {
    try {
      const { imagen } = req.body;
      if (!imagen || !imagen.startsWith("data:image")) {
        return res.json({ success: false, message: "Imagen inválida" });
      }

      const base64Data = imagen.replace(/^data:image\/png;base64,/, "").replace(/^data:image\/jpeg;base64,/, "");
      const fileName = `perfil-${req.session.usuario.id}-${Date.now()}.png`;
      const filePath = path.join(__dirname, "../../public/uploads", fileName);
      fs.writeFileSync(filePath, base64Data, "base64");

      // Delete old photo file if exists
      const user = await Usuario.findById(req.session.usuario.id);
      if (user && user.fotoPerfil) {
        const oldPath = path.join(__dirname, "../../public", user.fotoPerfil);
        if (fs.existsSync(oldPath)) {
          try { fs.unlinkSync(oldPath); } catch (e) { /* ignore */ }
        }
      }

      await Usuario.findByIdAndUpdate(req.session.usuario.id, {
        fotoPerfil: "/uploads/" + fileName,
      });
      req.session.usuario.fotoPerfil = "/uploads/" + fileName;

      res.json({ success: true, message: "Foto actualizada", foto: "/uploads/" + fileName });
    } catch (error) {
      console.error("Error al subir foto:", error);
      res.json({ success: false, message: "Error al subir la foto" });
    }
  },

  eliminarFoto: async (req, res) => {
    try {
      const user = await Usuario.findById(req.session.usuario.id);
      if (!user) return res.json({ success: false, message: "Usuario no encontrado" });

      // Delete file from disk
      if (user.fotoPerfil) {
        const filePath = path.join(__dirname, "../../public", user.fotoPerfil);
        if (fs.existsSync(filePath)) {
          try { fs.unlinkSync(filePath); } catch (e) { /* ignore */ }
        }
      }

      user.fotoPerfil = "";
      await user.save();
      req.session.usuario.fotoPerfil = null;

      res.json({ success: true, message: "Foto eliminada" });
    } catch (error) {
      console.error("Error al eliminar foto:", error);
      res.json({ success: false, message: "Error al eliminar la foto" });
    }
  },

  setVozPhrase: async (req, res) => {
    try {
      const { phrase } = req.body;
      if (!phrase || phrase.trim().length < 10) {
        return res.json({ success: false, message: "La frase debe tener al menos 10 caracteres" });
      }
      const user = await Usuario.findById(req.session.usuario.id);
      if (!user) return res.json({ success: false, message: "Usuario no encontrado" });
      user.vozPhrase = phrase.trim();
      await user.save();
      req.session.usuario.vozPhrase = user.vozPhrase;
      res.json({ success: true, message: "Frase guardada: \"" + user.vozPhrase + "\"", phrase: user.vozPhrase });
    } catch (error) {
      console.error("Error al guardar frase:", error);
      res.json({ success: false, message: "Error al guardar la frase" });
    }
  },
};

module.exports = perfilController;