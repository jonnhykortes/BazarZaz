const app = require("./src/app");
const { connectDB } = require("./src/db");

const PORT = process.env.PORT || 3000;

(async () => {
  await connectDB();
  app.listen(PORT, () => {
    console.log("Servidor corriendo en http://localhost:" + PORT);
  });
})();
