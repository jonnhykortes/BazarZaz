const mongoose = require("mongoose");

const pedidoItemSchema = new mongoose.Schema({
  producto: { type: mongoose.Schema.Types.ObjectId, ref: "Producto", required: true },
  nombre: { type: String, required: true },
  precio: { type: Number, required: true },
  cantidad: { type: Number, required: true, min: 1 },
  imagen: { type: String, required: true },
});

const pedidoSchema = new mongoose.Schema(
  {
    usuario: { type: mongoose.Schema.Types.ObjectId, ref: "Usuario", required: true },
    items: [pedidoItemSchema],
    total: { type: Number, required: true, min: 0 },
    fecha: { type: Date, default: Date.now },
    nombreCliente: { type: String, required: true, trim: true },
    emailCliente: { type: String, required: true, trim: true, lowercase: true },
    telefono: { type: String, required: true, trim: true },
    direccion: { type: String, required: true, trim: true },
    estado: {
      type: String,
      enum: ["pendiente", "pagado", "enviado", "cancelado"],
      default: "pendiente",
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Pedido", pedidoSchema);
