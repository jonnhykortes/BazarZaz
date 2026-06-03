const mongoose = require("mongoose");

const usuarioSchema = new mongoose.Schema(
  {
    username: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
    },
    nombre: {
      type: String,
      required: [true, "El nombre es obligatorio"],
      trim: true,
      match: [/^[a-zA-ZáéíóúÁÉÍÓÚñÑ\s]+$/, "El nombre no puede contener números"],
    },
    email: {
      type: String,
      required: [true, "El email es obligatorio"],
      unique: true,
      trim: true,
      lowercase: true,
    },
    edad: {
      type: Number,
      required: [true, "La edad es obligatoria"],
      min: [4, "La edad mínima es 4 años"],
      max: [120, "La edad máxima es 120 años"],
    },
    password: {
      type: String,
      required: [true, "El password es obligatorio"],
    },
    role: {
      type: String,
      enum: ["cliente", "admin"],
      default: "cliente",
    },
    fotoPerfil: {
      type: String,
      default: "",
    },
    fechaRegistro: {
      type: Date,
      default: Date.now,
    },
    faceDescriptor: {
      type: [Number],
      default: undefined,
    },
    voiceDescriptor: {
      type: [Number],
      default: undefined,
    },
    voiceDescriptors: {
      type: [[Number]],
      default: undefined,
    },
    audioPerfil: {
      type: String,
      default: "",
    },
    vozActivado: {
      type: Boolean,
      default: false,
    },
    facialActivado: {
      type: Boolean,
      default: false,
    },
    faceUpdatedAt: {
      type: Date,
      default: null,
    },
    vozPhrase: {
      type: String,
      default: undefined,
    },
    voiceUpdatedAt: {
      type: Date,
      default: null,
    },
    intentosFacial: {
      type: Number,
      default: 0,
    },
    intentosVoz: {
      type: Number,
      default: 0,
    },
    bloqueadoFacialHasta: {
      type: Date,
      default: null,
    },
    bloqueadoVozHasta: {
      type: Date,
      default: null,
    },
    accesoLogs: [
      {
        metodo: String,
        success: Boolean,
        ip: String,
        fecha: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true }
);

module.exports = mongoose.model("Usuario", usuarioSchema);
