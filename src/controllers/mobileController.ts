import { Request, Response } from "express";
import { pgClient } from "../config/db.js";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { userRoles, userStatus } from "../utils/constants.js";

export const login = async (req: Request, res: Response) => {
  try {
    const { username: _username, password: _password } = req.body;

    const username = _username?.trim();
    const password = _password?.trim();

    if (!username || !password) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    const { rows, rowCount } = await pgClient.query(
      `
      SELECT *
      FROM users
      WHERE (email = $1 OR employee_id = $1) AND role = $2
      LIMIT 1
      `,
      [username, userRoles.FOS],
    );

    if (!rowCount) {
      return res.status(400).json({
        error: "invalid username or password",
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
    );

    return res.json({
      message: "Login successful",
      token,
      user: {
        id: user.id,
        employee_id: user.employee_id,
        first_name: user.first_name,
        last_name: user.last_name,
        email: user.email,
      },
    });
  } catch (error: any) {
    console.error("error while logging in", error);
    return res
      .status(500)
      .json({ error: error?.message || "Something went wrong" });
  }
};
