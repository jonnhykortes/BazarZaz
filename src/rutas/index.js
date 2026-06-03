const web = require("./web.rutas");
const auth = require("./auth.rutas");
const productos = require("./productos.rutas");
const carrito = require("./carrito.rutas");
const pedidos = require("./pedidos.rutas");
const admin = require("./admin.rutas");

module.exports = { web, auth, productos, carrito, pedidos, admin };
