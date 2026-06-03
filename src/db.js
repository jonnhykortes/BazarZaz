const mongoose = require("mongoose");

async function connectDB() {
  const MONGO_URI = process.env.MONGO_URI;

  if (!MONGO_URI) {
    throw new Error("❌ MONGO_URI no está definida en variables de entorno");
  }

  try {
    await mongoose.connect(MONGO_URI, {
      serverSelectionTimeoutMS: 5000,
    });

    console.log("🟢 MongoDB conectado correctamente");
  } catch (error) {
    console.error("🔴 Error al conectar con MongoDB:", error.message);
    process.exit(1);
  }

  mongoose.connection.on("error", (err) => {
    console.error("🔴 Error en conexión MongoDB:", err.message);
  });
}

module.exports = { connectDB };