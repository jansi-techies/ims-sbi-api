import { Router } from "express";
import { isAuthorised } from "../middlewares/authMiddleware.js";
import { userRoles } from "../utils/constants.js";
import {
  createFos,
  listFosUsers,
  updateFos,
} from "./../controllers/fosController.js";

const fosRouter = Router();

fosRouter.post(
  "/",
  isAuthorised([
    userRoles.SBI_SUPER_ADMIN,
    userRoles.WALNUT_SUPER_ADMIN,
    userRoles.ZSM,
  ]),
  createFos,
);
fosRouter.get(
  "/",
  isAuthorised([
    userRoles.SBI_SUPER_ADMIN,
    userRoles.WALNUT_SUPER_ADMIN,
    userRoles.ZSM,
  ]),
  listFosUsers,
);
fosRouter.put(
  "/:fos_id",
  isAuthorised([
    userRoles.SBI_SUPER_ADMIN,
    userRoles.WALNUT_SUPER_ADMIN,
    userRoles.ZSM,
  ]),
  updateFos,
);

export default fosRouter;
