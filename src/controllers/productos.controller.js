const Producto = require("../models/Producto");
const { isValidObjectId } = require("../middlewares/validators");

const productosController = {
  index: async (req, res) => {
    try {
      const productos = await Producto.find().sort({ createdAt: -1 });
      res.render("productos/index", { productos, mensaje: null });
    } catch (error) {
      console.error("Error al listar productos:", error);
      res.render("productos/index", { productos: [], mensaje: { type: "error", text: "Error al cargar productos" } });
    }
  },

  show: async (req, res) => {
    try {
      const { id } = req.params;
      if (!isValidObjectId(id)) {
        return res.status(404).render("404");
      }
      const producto = await Producto.findById(id);
      if (!producto) {
        return res.status(404).render("404");
      }
      res.render("productos/show", { producto });
    } catch (error) {
      console.error("Error al mostrar producto:", error);
      res.status(500).render("error", { message: "Error al cargar el producto" });
    }
  },
};

module.exports = productosController;
