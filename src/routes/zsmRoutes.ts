import { Router } from "express";
import { isAuthorised } from "../middlewares/authMiddleware.js";
import { userRoles } from "../utils/constants.js";
import {
  createZsm,
  listZsms,
  updateZsm,
} from "../controllers/zsmController.js";

const zsmRouter = Router();

zsmRouter.post(
  "/",
  isAuthorised([userRoles.SBI_SUPER_ADMIN, userRoles.WALNUT_SUPER_ADMIN]),
  createZsm,
);
zsmRouter.get(
  "/",
  isAuthorised([userRoles.SBI_SUPER_ADMIN, userRoles.WALNUT_SUPER_ADMIN]),
  listZsms,
);
zsmRouter.put(
  "/:zsm_id",
  isAuthorised([userRoles.SBI_SUPER_ADMIN, userRoles.WALNUT_SUPER_ADMIN]),
  updateZsm,
);

export default zsmRouter;
