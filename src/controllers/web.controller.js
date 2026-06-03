const Producto = require("../models/Producto");

const webController = {
  home: async (req, res) => {
    try {
      const destacados = await Producto.find().sort({ createdAt: -1 }).limit(4);
      res.render("public/home", { destacados });
    } catch (error) {
      console.error("Error al cargar home:", error);
      res.render("public/home", { destacados: [] });
    }
  },
};

module.exports = webController;
