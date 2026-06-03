const auth = require("./auth.controller");
const web = require("./web.controller");
const productos = require("./productos.controller");
const carrito = require("./carrito.controller");
const pedidos = require("./pedidos.controller");
const admin = require("./admin.controller");

module.exports = { auth, web, productos, carrito, pedidos, admin };
