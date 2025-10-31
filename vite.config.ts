import { defineConfig } from "vite";
import path from "path";

export default defineConfig({
  server: {
    host: true,
    port: 5173,
    https: {
      key: path.resolve(__dirname, "src/localhost+2-key.pem"),
      cert: path.resolve(__dirname, "src/localhost+2.pem"),
    },
  },
});
