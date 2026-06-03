const Producto = require("../models/Producto");
const { isValidObjectId } = require("../middlewares/validators");

const carritoController = {
  index: (req, res) => {
    const carrito = req.session.carrito || [];
    let total = 0;
    for (const item of carrito) {
      total += item.precio * item.cantidad;
    }
    const mensajeCarrito = req.session.mensajeCarrito || null;
    req.session.mensajeCarrito = null;
    res.render("carrito/index", { carrito, total, mensaje: null, mensajeCarrito });
  },

  add: async (req, res) => {
    try {
      const { id } = req.params;
      const { cantidad } = req.body;

      if (!isValidObjectId(id)) {
        return res.status(404).render("404");
      }

      const producto = await Producto.findById(id);
      if (!producto) {
        return res.status(404).render("404");
      }

      const qty = parseInt(cantidad, 10) || 1;
      if (qty < 1) {
        return res.redirect("/carrito");
      }

      if (qty > producto.stock) {
        req.session.mensajeCarrito = { type: "error", text: `Stock insuficiente. Disponible: ${producto.stock}` };
        return res.redirect("/carrito");
      }

      if (!req.session.carrito) {
        req.session.carrito = [];
      }

      const carrito = req.session.carrito;
      const existe = carrito.find((item) => item.id === id);

      if (existe) {
        const nuevaCantidad = existe.cantidad + qty;
        if (nuevaCantidad > producto.stock) {
          req.session.mensajeCarrito = { type: "error", text: `Stock insuficiente. Disponible: ${producto.stock}` };
          return res.redirect("/carrito");
        }
        existe.cantidad = nuevaCantidad;
      } else {
        carrito.push({
          id: producto._id.toString(),
          nombre: producto.nombre,
          precio: producto.precio,
          imagen: producto.imagen,
          cantidad: qty,
          stock: producto.stock,
        });
      }

      req.session.mensajeCarrito = { type: "success", text: "Producto agregado al carrito" };
      res.redirect("/carrito");
    } catch (error) {
      console.error("Error al agregar al carrito:", error);
      res.redirect("/carrito");
    }
  },

  remove: (req, res) => {
    const { id } = req.params;
    if (req.session.carrito) {
      req.session.carrito = req.session.carrito.filter((item) => item.id !== id);
    }
    res.redirect("/carrito");
  },

  clear: (req, res) => {
    req.session.carrito = [];
    res.redirect("/carrito");
  },

  update: (req, res) => {
    try {
      const { id } = req.params;
      const { cantidad } = req.body;
      const qty = parseInt(cantidad, 10);

      if (qty < 1) {
        return res.redirect("/carrito");
      }

      if (req.session.carrito) {
        const item = req.session.carrito.find((i) => i.id === id);
        if (item) {
          if (qty > item.stock) {
            req.session.mensajeCarrito = { type: "error", text: `Stock insuficiente. Máximo: ${item.stock}` };
            return res.redirect("/carrito");
          }
          item.cantidad = qty;
        }
      }

      res.redirect("/carrito");
    } catch (error) {
      console.error("Error al actualizar carrito:", error);
      res.redirect("/carrito");
    }
  },
};

module.exports = carritoController;
