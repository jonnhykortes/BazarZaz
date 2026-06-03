const mongoose = require("mongoose");

function validateUserData(data) {
  const errors = [];
  if (!data.nombre || data.nombre.trim() === "") {
    errors.push({ type: "error", text: "El nombre es obligatorio" });
  } else if (/\d/.test(data.nombre)) {
    errors.push({ type: "error", text: "El nombre no puede contener números" });
  }
  if (!data.email || data.email.trim() === "") {
    errors.push({ type: "error", text: "El email es obligatorio" });
  }
  const edad = parseInt(data.edad, 10);
  if (!data.edad || isNaN(edad) || edad < 4 || edad > 120) {
    errors.push({ type: "error", text: "La edad debe estar entre 4 y 120 años" });
  }
  return errors;
}

function validatePassword(password, confirmPassword) {
  const errors = [];
  if (!password || password.length < 8) {
    errors.push({ type: "error", text: "El password debe tener al menos 8 caracteres" });
  }
  if (!/[A-Z]/.test(password)) {
    errors.push({ type: "error", text: "El password debe tener al menos una mayúscula" });
  }
  if (!/[a-z]/.test(password)) {
    errors.push({ type: "error", text: "El password debe tener al menos una minúscula" });
  }
  if (!/\d/.test(password)) {
    errors.push({ type: "error", text: "El password debe tener al menos un número" });
  }
  if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)) {
    errors.push({ type: "error", text: "El password debe tener al menos un carácter especial" });
  }
  if (password !== confirmPassword) {
    errors.push({ type: "error", text: "Las contraseñas no coinciden" });
  }
  return errors;
}

function validateProductData(data) {
  const errors = [];
  if (!data.nombre || data.nombre.trim() === "") {
    errors.push({ type: "error", text: "El nombre del producto es obligatorio" });
  }
  const precio = parseFloat(data.precio);
  if (data.precio === "" || isNaN(precio) || precio < 0) {
    errors.push({ type: "error", text: "El precio debe ser un número válido mayor o igual a 0" });
  }
  const stock = parseInt(data.stock, 10);
  if (data.stock === "" || isNaN(stock) || stock < 0) {
    errors.push({ type: "error", text: "El stock debe ser un número válido mayor o igual a 0" });
  }
  if (!data.descripcion || data.descripcion.trim() === "") {
    errors.push({ type: "error", text: "La descripción es obligatoria" });
  }
  return errors;
}

function isValidObjectId(id) {
  return mongoose.Types.ObjectId.isValid(id);
}

module.exports = {
  validateUserData,
  validatePassword,
  validateProductData,
  isValidObjectId,
};
