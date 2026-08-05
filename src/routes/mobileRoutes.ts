import { Router } from "express";
import { login } from "../controllers/mobileController.js";

const mobileRouter = Router();

mobileRouter.post("/login", login);

export default mobileRouter;
