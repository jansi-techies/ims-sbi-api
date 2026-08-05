import { Router } from "express";
import {
  createWarehouse,
  listWarehouses,
  updateWarehouse,
} from "../controllers/warehouseController.js";
import { isAuthorised } from "../middlewares/authMiddleware.js";
import { userRoles } from "../utils/constants.js";

const warehouseRouter = Router();

warehouseRouter.post(
  "/",
  isAuthorised([userRoles.WALNUT_SUPER_ADMIN, userRoles.SBI_SUPER_ADMIN]),
  createWarehouse,
);
warehouseRouter.get(
  "/",
  isAuthorised([
    userRoles.SBI_SUPER_ADMIN,
    userRoles.WALNUT_SUPER_ADMIN,
    userRoles.ZSM,
  ]),
  listWarehouses,
);
warehouseRouter.put(
  "/:warehouse_id",
  isAuthorised([userRoles.WALNUT_SUPER_ADMIN, userRoles.SBI_SUPER_ADMIN]),
  updateWarehouse,
);

export default warehouseRouter;
