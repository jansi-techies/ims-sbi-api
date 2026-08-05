import express from "express";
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
