const Usuario = require("../models/Usuario");
const Producto = require("../models/Producto");
const Pedido = require("../models/Pedido");

const reportesController = {
  index: async (req, res) => {
    try {
      const usuarios = await Usuario.countDocuments();
      const productos = await Producto.countDocuments();
      const pedidos = await Pedido.countDocuments();
      const ventas = await Pedido.aggregate([
        { $match: { estado: { $ne: "cancelado" } } },
        { $group: { _id: null, total: { $sum: "$total" } } },
      ]);
      const totalVentas = ventas.length > 0 ? ventas[0].total : 0;

      res.render("admin/reportes", {
        titulo: "Reportes",
        usuarios,
        productos,
        pedidos,
        totalVentas,
        mensaje: null,
      });
    } catch (error) {
      console.error("Error en reportes:", error);
      res.status(500).render("error", { message: "Error al cargar reportes" });
    }
  },

  usuarios: async (req, res) => {
    try {
      const usuarios = await Usuario.find().sort({ createdAt: -1 });
      res.render("reportes/usuarios", { titulo: "Reporte de Usuarios", usuarios, mensaje: null });
    } catch (error) {
      res.status(500).render("error", { message: "Error al generar reporte" });
    }
  },

  productos: async (req, res) => {
    try {
      const productos = await Producto.find().sort({ createdAt: -1 });
      res.render("reportes/productos", { titulo: "Reporte de Productos", productos, mensaje: null });
    } catch (error) {
      res.status(500).render("error", { message: "Error al generar reporte" });
    }
  },

  pedidos: async (req, res) => {
    try {
      const pedidos = await Pedido.find()
        .populate("usuario", "nombre email")
        .sort({ createdAt: -1 });
      res.render("reportes/pedidos", { titulo: "Reporte de Pedidos", pedidos, mensaje: null });
    } catch (error) {
      res.status(500).render("error", { message: "Error al generar reporte" });
    }
  },

  ventas: async (req, res) => {
    try {
      const pedidos = await Pedido.find({ estado: { $ne: "cancelado" } })
        .populate("usuario", "nombre email")
        .sort({ createdAt: -1 });
      const total = pedidos.reduce((sum, p) => sum + p.total, 0);
      res.render("reportes/ventas", { titulo: "Reporte de Ventas", pedidos, total, mensaje: null });
    } catch (error) {
      res.status(500).render("error", { message: "Error al generar reporte" });
    }
  },
};

module.exports = reportesController;
