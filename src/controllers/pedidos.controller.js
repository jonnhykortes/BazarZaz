const Pedido = require("../models/Pedido");
const Producto = require("../models/Producto");

const pedidosController = {
  checkout: (req, res) => {
    const carrito = req.session.carrito || [];
    if (carrito.length === 0) {
      return res.redirect("/carrito");
    }
    let total = 0;
    for (const item of carrito) {
      total += item.precio * item.cantidad;
    }
    res.render("pedidos/checkout", { carrito, total, mensaje: null });
  },

  placeOrder: async (req, res) => {
    try {
      const carrito = req.session.carrito || [];
      if (carrito.length === 0) {
        return res.redirect("/carrito");
      }

      const { nombreCliente, emailCliente, telefono, direccion } = req.body;

      if (!nombreCliente || !emailCliente || !telefono || !direccion) {
        const total = carrito.reduce((sum, item) => sum + item.precio * item.cantidad, 0);
        return res.render("pedidos/checkout", {
          carrito,
          total,
          mensaje: { type: "error", text: "Todos los campos son obligatorios" },
        });
      }

      for (const item of carrito) {
        const producto = await Producto.findById(item.id);
        if (!producto || producto.stock < item.cantidad) {
          const total = carrito.reduce((sum, i) => sum + i.precio * i.cantidad, 0);
          return res.render("pedidos/checkout", {
            carrito,
            total,
            mensaje: { type: "error", text: `Stock insuficiente para: ${item.nombre}` },
          });
        }
      }

      const items = carrito.map((item) => ({
        producto: item.id,
        nombre: item.nombre,
        precio: item.precio,
        cantidad: item.cantidad,
        imagen: item.imagen,
      }));

      const total = carrito.reduce((sum, item) => sum + item.precio * item.cantidad, 0);

      const order = new Pedido({
        usuario: req.session.usuario.id,
        items,
        total,
        nombreCliente: nombreCliente.trim(),
        emailCliente: emailCliente.toLowerCase().trim(),
        telefono: telefono.trim(),
        direccion: direccion.trim(),
      });

      for (const item of carrito) {
        await Producto.findByIdAndUpdate(item.id, { $inc: { stock: -item.cantidad } });
      }

      await order.save();
      req.session.carrito = [];

      res.render("pedidos/checkout", {
        carrito: [],
        total: 0,
        mensaje: { type: "success", text: "Pedido realizado con éxito" },
      });
    } catch (error) {
      console.error("Error al crear pedido:", error);
      const carrito = req.session.carrito || [];
      const total = carrito.reduce((sum, item) => sum + item.precio * item.cantidad, 0);
      res.render("pedidos/checkout", {
        carrito,
        total,
        mensaje: { type: "error", text: "Error al procesar el pedido" },
      });
    }
  },
  historial: async (req, res) => {
    try {
      const pedidos = await Pedido.find({ usuario: req.session.usuario.id })
        .sort({ createdAt: -1 });
      res.render("pedidos/historial", { pedidos, mensaje: null });
    } catch (error) {
      console.error("Error al cargar historial:", error);
      res.render("pedidos/historial", { pedidos: [], mensaje: { type: "error", text: "Error al cargar el historial" } });
    }
  },
};

module.exports = pedidosController;
