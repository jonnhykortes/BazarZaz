const bcrypt = require("bcrypt");
const Usuario = require("../models/Usuario");
const Producto = require("../models/Producto");
const Pedido = require("../models/Pedido");
const {
  validateUserData,
  validatePassword,
  validateProductData,
  isValidObjectId,
} = require("../middlewares/validators");
const path = require("path");
const fs = require("fs");

const adminController = {
  dashboard: async (req, res) => {
    try {
      const totalUsers = await Usuario.countDocuments();
      const totalProducts = await Producto.countDocuments();
      const totalOrders = await Pedido.countDocuments();
      const ultimosUsers = await Usuario.find().sort({ createdAt: -1 }).limit(5);
      const ultimosProducts = await Producto.find().sort({ createdAt: -1 }).limit(5);
      const ultimosOrders = await Pedido.find()
        .populate("usuario", "nombre email")
        .sort({ createdAt: -1 })
        .limit(5);

      res.render("admin/dashboard", {
        totalUsers,
        totalProducts,
        totalOrders,
        ultimosUsers,
        ultimosProducts,
        ultimosOrders,
      });
    } catch (error) {
      console.error("Error en dashboard:", error);
      res.status(500).render("error", { message: "Error al cargar el dashboard" });
    }
  },

  usuarios: async (req, res) => {
    try {
      const usuarios = await Usuario.find().sort({ createdAt: -1 });
      res.render("admin/usuarios", { usuarios, mensaje: null });
    } catch (error) {
      console.error("Error al listar usuarios:", error);
      res.render("admin/usuarios", { usuarios: [], mensaje: { type: "error", text: "Error al cargar usuarios" } });
    }
  },

  usuarioForm: async (req, res) => {
    try {
      const { id } = req.params;
      if (id === "nuevo") {
        return res.render("admin/usuario-form", { usuario: null, mensaje: null });
      }
      if (!isValidObjectId(id)) {
        return res.status(404).render("404");
      }
      const usuario = await Usuario.findById(id);
      if (!usuario) {
        return res.status(404).render("404");
      }
      res.render("admin/usuario-form", { usuario, mensaje: null });
    } catch (error) {
      console.error("Error al cargar formulario usuario:", error);
      res.status(500).render("error", { message: "Error al cargar usuario" });
    }
  },

  usuarioSave: async (req, res) => {
    try {
      const { id } = req.params;
      const { nombre, email, edad, role } = req.body;

      const errors = validateUserData(req.body);
      if (errors.length > 0) {
        const usuario = id !== "nuevo" ? await Usuario.findById(id) : null;
        return res.render("admin/usuario-form", { usuario, mensaje: errors[0] });
      }

      if (id === "nuevo") {
        const existe = await Usuario.findOne({ email: email.toLowerCase() });
        if (existe) {
          return res.render("admin/usuario-form", {
            usuario: null,
            mensaje: { type: "error", text: "El email ya está registrado" },
          });
        }
        const defaultPass = "Usuario1!a";
        const salt = await bcrypt.genSalt(10);
        const hashed = await bcrypt.hash(defaultPass, salt);

        await Usuario.create({
          nombre: nombre.trim(),
          email: email.toLowerCase().trim(),
          edad: parseInt(edad, 10),
          password: hashed,
          role: role || "cliente",
        });
      } else {
        if (!isValidObjectId(id)) {
          return res.status(404).render("404");
        }
        await Usuario.findByIdAndUpdate(id, {
          nombre: nombre.trim(),
          email: email.toLowerCase().trim(),
          edad: parseInt(edad, 10),
          role: role || "cliente",
        });
      }

      res.redirect("/admin/usuarios");
    } catch (error) {
      console.error("Error al guardar usuario:", error);
      res.render("admin/usuario-form", {
        usuario: null,
        mensaje: { type: "error", text: "Error al guardar usuario" },
      });
    }
  },

  usuarioDelete: async (req, res) => {
    try {
      const { id } = req.params;
      if (!isValidObjectId(id)) {
        return res.status(404).render("404");
      }
      await Usuario.findByIdAndDelete(id);
      res.redirect("/admin/usuarios");
    } catch (error) {
      console.error("Error al eliminar usuario:", error);
      res.redirect("/admin/usuarios");
    }
  },

  changePassword: async (req, res) => {
    try {
      const { id } = req.params;
      const { newPassword, confirmPassword } = req.body;

      const errors = validatePassword(newPassword, confirmPassword);
      if (errors.length > 0) {
        return res.json({ success: false, message: errors[0].text });
      }

      if (!isValidObjectId(id)) {
        return res.json({ success: false, message: "ID inválido" });
      }

      const salt = await bcrypt.genSalt(10);
      const hashed = await bcrypt.hash(newPassword, salt);
      await Usuario.findByIdAndUpdate(id, { password: hashed });

      return res.json({ success: true, message: "Contraseña actualizada con éxito" });
    } catch (error) {
      console.error("Error al cambiar password:", error);
      return res.json({ success: false, message: "Error al cambiar la contraseña" });
    }
  },

  productos: async (req, res) => {
    try {
      const productos = await Producto.find().sort({ createdAt: -1 });
      res.render("admin/productos", { productos, mensaje: null });
    } catch (error) {
      console.error("Error al listar productos admin:", error);
      res.render("admin/productos", { productos: [], mensaje: { type: "error", text: "Error al cargar productos" } });
    }
  },

  productoForm: async (req, res) => {
    try {
      const { id } = req.params;
      if (id === "nuevo") {
        return res.render("productos/form", { producto: null, mensaje: null });
      }
      if (!isValidObjectId(id)) {
        return res.status(404).render("404");
      }
      const producto = await Producto.findById(id);
      if (!producto) {
        return res.status(404).render("404");
      }
      res.render("productos/form", { producto, mensaje: null });
    } catch (error) {
      console.error("Error al cargar formulario producto:", error);
      res.status(500).render("error", { message: "Error al cargar el producto" });
    }
  },

  productoSave: async (req, res) => {
    try {
      const { id } = req.params;
      const { nombre, precio, descripcion, stock } = req.body;

      const errors = validateProductData(req.body);
      if (errors.length > 0) {
        const producto = id !== "nuevo" ? await Producto.findById(id) : null;
        return res.render("productos/form", { producto, mensaje: errors[0] });
      }

      const data = {
        nombre: nombre.trim(),
        precio: parseFloat(precio),
        descripcion: descripcion.trim(),
        stock: parseInt(stock, 10),
      };

      if (req.file) {
        data.imagen = "/uploads/" + req.file.filename;
      }

      if (id === "nuevo") {
        await Producto.create(data);
      } else {
        if (!isValidObjectId(id)) {
          return res.status(404).render("404");
        }
        if (!req.file) {
          const old = await Producto.findById(id);
          if (old && old.imagen) {
            data.imagen = old.imagen;
          }
        }
        await Producto.findByIdAndUpdate(id, data);
      }

      res.redirect("/admin/productos");
    } catch (error) {
      console.error("Error al guardar producto:", error);
      res.render("productos/form", {
        producto: null,
        mensaje: { type: "error", text: "Error al guardar el producto" },
      });
    }
  },

  productoDelete: async (req, res) => {
    try {
      const { id } = req.params;
      if (!isValidObjectId(id)) {
        return res.status(404).render("404");
      }
      const producto = await Producto.findById(id);
      if (producto && producto.imagen && producto.imagen.startsWith("/uploads/")) {
        const filePath = path.join(__dirname, "../../public", producto.imagen);
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      }
      await Producto.findByIdAndDelete(id);
      res.redirect("/admin/productos");
    } catch (error) {
      console.error("Error al eliminar producto:", error);
      res.redirect("/admin/productos");
    }
  },

  pedidos: async (req, res) => {
    try {
      const pedidos = await Pedido.find()
        .populate("usuario", "nombre email")
        .sort({ createdAt: -1 });
      res.render("admin/pedidos", { pedidos, mensaje: null });
    } catch (error) {
      console.error("Error al listar pedidos:", error);
      res.render("admin/pedidos", { pedidos: [], mensaje: { type: "error", text: "Error al cargar pedidos" } });
    }
  },

  updateOrderStatus: async (req, res) => {
    try {
      const { id } = req.params;
      const { estado } = req.body;

      if (!isValidObjectId(id)) {
        return res.status(404).json({ error: "ID inválido" });
      }

      const valid = ["pendiente", "pagado", "enviado", "cancelado"];
      if (!valid.includes(estado)) {
        return res.status(400).json({ error: "Estado no válido" });
      }

      await Pedido.findByIdAndUpdate(id, { estado });
      res.redirect("/admin/pedidos");
    } catch (error) {
      console.error("Error al actualizar estado:", error);
      res.redirect("/admin/pedidos");
    }
  },
};

module.exports = adminController;
