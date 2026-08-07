import express from "express";
import cors from "cors";
import { connectDB } from "./config/db.js";
import dotenv from "dotenv";
import authRouter from "./routes/authRoutes.js";
import warehouseRouter from "./routes/warehouseRoutes.js";
import mobileRouter from "./routes/mobileRoutes.js";
import zsmRouter from "./routes/zsmRoutes.js";
import fosRouter from "./routes/fosRoutes.js";
import shipmentRouter from "./routes/shipmentRoutes.js";
import morgan from "morgan";

dotenv.config();

const app = express();

// ── CORS — allow the Vite dev server and any origin listed in CORS_ORIGIN ──
// In production, set CORS_ORIGIN to the exact frontend domain.
const allowedOrigins = (process.env.CORS_ORIGIN ?? "http://localhost:5173")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow server-to-server calls (no Origin header) and listed origins
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error(`CORS: origin '${origin}' not allowed`));
      }
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "ngrok-skip-browser-warning"],
    credentials: false,
  })
);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(morgan("combined"));

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

const port = parseInt(process.env.PORT ?? "8080", 10);

const baseUrl = process.env.BASE_URL || "/api";

app.use(`${baseUrl}/auth`, authRouter);
app.use(`${baseUrl}/fos`, fosRouter);
app.use(`${baseUrl}/mobile`, mobileRouter);
app.use(`${baseUrl}/shipments`, shipmentRouter);
app.use(`${baseUrl}/warehouses`, warehouseRouter);
app.use(`${baseUrl}/zsm`, zsmRouter);

const start = async (): Promise<void> => {
  await connectDB();

  app.listen(port, () => {
    console.log(`Server running on port ${port}`);
  });
};

start().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
