import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { userRoles } from "../utils/constants.js";
import { AuthenticatedUser } from "../types/authTypes.js";

export const isAuthorised =
  (allowedRoles?: string[]) =>
  (req: Request, res: Response, next: NextFunction) => {
    const authHeader = req.header("Authorization");

    const token = authHeader?.startsWith("Bearer ")
      ? authHeader.slice(7).trim()
      : null;

    if (!token) {
      return res.status(401).json({
        error: "Access denied: No token provided",
      });
    }

    try {
      const decodedToken = jwt.verify(
        token,
        process.env.JWT_SECRET as string,
      ) as AuthenticatedUser;

      if (allowedRoles && !allowedRoles.includes(decodedToken.role)) {
        return res.status(403).json({
          error: "Access denied: You don't have enough permissions",
        });
      }

      req.user = decodedToken;

      next();
    } catch {
      return res.status(401).json({
        error: "Invalid token",
      });
    }
  };
