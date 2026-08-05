import { Request, Response } from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { pgClient } from "../config/db.js";
import { userRoles, userStatus } from "../utils/constants.js";

export const login = async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    const { rows, rowCount } = await pgClient.query(
      `
      SELECT *
      FROM users
      WHERE email = $1
      AND role != $2
      LIMIT 1
      `,
      [email, userRoles.FOS],
    );

    if (!rowCount) {
      return res.status(400).json({
        message: "Invalid email or password",
      });
    }

    const user = rows[0];

    if (user.status === userStatus.INACTIVE) {
      return res.status(403).json({ error: "user account is inactive" });
    }
    const isValidPassword = await bcrypt.compare(password, user.password);

    if (!isValidPassword) {
      return res.status(401).json({
        message: "Invalid email or password",
      });
    }

    const token = jwt.sign(
      {
        id: user.id,
        role: user.role,
        email: user.email,
        employee_id: user.employee_id,
      },
      process.env.JWT_SECRET as string,
      {
        expiresIn: "30d",
      },
    );

    delete user.password;

    return res.json({
      message: "Login successful",
      token,
      expiresIn: "30d",
      user,
    });
  } catch (error: any) {
    console.error("error while logging in", error);
    return res
      .status(500)
      .json({ error: error?.message || "Something went wrong" });
  }
};
