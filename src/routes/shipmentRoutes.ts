import { Router } from "express";
import multer from "multer";
import {
  createShipment,
  listShipments,
  getShipmentById,
  receiveShipment,
} from "../controllers/shipmentController.js";
import { isAuthorised } from "../middlewares/authMiddleware.js";
import { userRoles } from "../utils/constants.js";

const shipmentRouter = Router();

// Multer config for file upload (in-memory)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter: (_req, file, cb) => {
    const allowedMimes = [
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", // .xlsx
      "application/vnd.ms-excel", // .xls
      "text/csv",
    ];
    if (allowedMimes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Only .xlsx, .xls, and .csv files are allowed"));
    }
  },
});

// 1. Create shipment (with file or JSON imeis) - Walnut Superadmin only
shipmentRouter.post(
  "/",
  isAuthorised([userRoles.WALNUT_SUPER_ADMIN]),
  upload.single("file"),
  createShipment,
);

// 2. List shipments - SA sees all, ZSM sees only their warehouse shipments
shipmentRouter.get(
  "/",
  isAuthorised([
    userRoles.WALNUT_SUPER_ADMIN,
    userRoles.SBI_SUPER_ADMIN,
    userRoles.ZSM,
  ]),
  listShipments,
);

// 3. Get shipment by ID with devices
shipmentRouter.get(
  "/:shipment_id",
  isAuthorised([
    userRoles.WALNUT_SUPER_ADMIN,
    userRoles.SBI_SUPER_ADMIN,
    userRoles.ZSM,
  ]),
  getShipmentById,
);

// 4. Receive shipment - update status to RECEIVED with received_devices and received_at
shipmentRouter.patch(
  "/:shipment_id/receive",
  isAuthorised([userRoles.WALNUT_SUPER_ADMIN, userRoles.ZSM]),
  receiveShipment,
);

export default shipmentRouter;
