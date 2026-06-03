const express = require("express");
const session = require("express-session");
const expressLayouts = require("express-ejs-layouts");
const path = require("path");

const webRoutes = require("./rutas/web.rutas");
const authRoutes = require("./rutas/auth.rutas");
const productosRoutes = require("./rutas/productos.rutas");
const carritoRoutes = require("./rutas/carrito.rutas");
const pedidosRoutes = require("./rutas/pedidos.rutas");
const adminRoutes = require("./rutas/admin.rutas");
const reportesRoutes = require("./rutas/reportes.rutas");
const perfilRoutes = require("./rutas/perfil.rutas");

const app = express();

app.use(express.urlencoded({ extended: true }));
app.use(express.json({ limit: "10mb" }));

app.use(
  session({
    secret: "bazarzaz-secret-key-2024",
    resave: false,
    saveUninitialized: true,
    cookie: { maxAge: 24 * 60 * 60 * 1000 },
  })
);

app.use(express.static(path.join(__dirname, "../public")));

app.use((req, res, next) => {
  res.locals.usuario = req.session.usuario || null;
  res.locals.carrito = req.session.carrito || [];
  next();
});

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "vistas"));
app.use(expressLayouts);
app.set("layout", "layouts/main");

app.use("/", webRoutes);
app.use("/auth", authRoutes);
app.use("/productos", productosRoutes);
app.use("/carrito", carritoRoutes);
app.use("/pedidos", pedidosRoutes);
app.use("/admin", adminRoutes);
app.use("/reportes", reportesRoutes);
app.use("/perfil", perfilRoutes);

app.use((req, res) => {
  res.status(404).render("404");
});

app.use((err, req, res, next) => {
  console.error("Error global:", err);

  if (err.code === "LIMIT_FILE_SIZE") {
    return res.status(400).render("error", {
      message: "El archivo excede el tamaño máximo de 3MB",
    });
  }

  if (err.message && err.message.includes("Solo se permiten")) {
    return res.status(400).render("error", {
      message: err.message,
    });
  }

  res.status(500).render("error", {
    message: "Error interno del servidor",
  });
});

module.exports = app;
