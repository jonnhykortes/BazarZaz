function isAuth(req, res, next) {
  if (req.session && req.session.usuario) {
    return next();
  }
  res.redirect("/auth/login");
}

function isAdmin(req, res, next) {
  if (req.session && req.session.usuario && req.session.usuario.role === "admin") {
    return next();
  }
  res.redirect("/");
}

module.exports = { isAuth, isAdmin };
