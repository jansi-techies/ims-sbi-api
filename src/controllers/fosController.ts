import { Request, Response } from "express";
import { pgClient } from "../config/db.js";
import bcrypt from "bcrypt";
import { validator } from "../utils/validator.js";
import { userRoles } from "../utils/constants.js";

export const createFos = async (req: Request, res: Response) => {
  const { role: _role, id } = req.user;
  try {
    const {
      employee_id,
      first_name,
      last_name,
      email,
      phone,
      password,
      zsm_id,
      location,
    } = req.body || {};

    if (
      !employee_id ||
      !first_name ||
      !last_name ||
      !email ||
      !phone ||
      !password ||
      !zsm_id ||
      !location
    ) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    if (!validator.isUsername(first_name) || !validator.isUsername(last_name)) {
      return res.status(400).json({ error: "invalid first or last name" });
    }

    if (!validator.isEmail(email)) {
      return res.status(400).json({ error: "invalid email" });
    }

    if (!validator.isMobilePhone(phone)) {
      return res.status(400).json({ error: "invalid phone" });
    }

    if (!validator.isStrongPassword(password)) {
      return res.status(400).json({ error: "Password is weak" });
    }

    if (!validator.isValidUUID(zsm_id)) {
      return res.status(400).json({ error: "invalid zsm ID" });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const { rowCount: existingUser } = await pgClient.query(
      `SELECT id FROM users WHERE employee_id = $1 OR email = $2 OR phone = $3 LIMIT 1`,
      [employee_id, normalizedEmail, phone],
    );

    if (existingUser) {
      return res
        .status(400)
        .json({ error: "user with these details already exists" });
    }

    const { rows: existingZsm } = await pgClient.query(
      `SELECT * FROM users WHERE id = $1`,
      [zsm_id],
    );

    if (!existingZsm[0] || existingZsm[0]?.role !== userRoles.ZSM) {
      return res.status(400).json({ error: "No ZSM found" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const { rows } = await pgClient.query(
      `INSERT INTO users (employee_id, first_name, last_name, email, phone, password, role, created_by, reporting_to, location) 
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id, employee_id, first_name, last_name, email, phone, password, role, location, status, created_at, updated_at`,
      [
        employee_id,
        first_name,
        last_name,
        normalizedEmail,
        phone,
        hashedPassword,
        userRoles.FOS,
        id,
        zsm_id,
        location,
      ],
    );

    const user = rows[0];

    return res.status(201).json({ message: "FOS created successfully" });
  } catch (error: any) {
    console.error("error creating user", error);
    return res
      .status(500)
      .json({ error: error?.message || "Something went wrong" });
  }
};

export const listFosUsers = async (req: Request, res: Response) => {
  try {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const page = Number(req.query.page) || 1;
    const limit = Number(req.query.limit) || 10;
    const offset = (page - 1) * limit;

    const baseQuery = `
SELECT
    f.id,
    f.employee_id,
    f.first_name,
    f.last_name,
    CONCAT(f.first_name,' ',f.last_name) AS name,
    f.email,
    f.phone,
    f.location,
    f.status,
    f.reporting_to AS zsm_id,
    z.employee_id AS zsm_employee_id,
    CONCAT(z.first_name,' ',z.last_name) AS zsm_name
FROM users f
LEFT JOIN users z
ON f.reporting_to = z.id`;

    const whereCondition = [`f.role=$1`];
    const queryParams: (string | number)[] = [userRoles.FOS];

    if (q) {
      whereCondition.push(`(f.first_name ILIKE $${queryParams.length + 1} OR f.last_name ILIKE $${queryParams.length + 1} OR f.employee_id ILIKE $${queryParams.length + 1}
            OR f.email ILIKE $${queryParams.length + 1}
            OR f.phone ILIKE $${queryParams.length + 1})
            `);
      queryParams.push(`%${q}%`);
    }

    const whereClause = `WHERE ` + whereCondition.join(" AND ");
    // const countQuery = `SELECT COUNT(*) FROM users ${whereClause}`;
const countQuery = `
SELECT COUNT(*)
FROM users f
LEFT JOIN users z
ON f.reporting_to = z.id
${whereClause}
`;
    const finalQuery = `
        ${baseQuery} 
        ${whereClause} 
        ORDER BY f.updated_at DESC LIMIT $${queryParams.length + 1} 
        OFFSET $${queryParams.length + 2}`;

    queryParams.push(limit, offset);

    const [dataResult, countResult] = await Promise.all([
      pgClient.query(finalQuery, queryParams),
      pgClient.query(countQuery, queryParams.slice(0, -2)),
    ]);

    const { rows } = dataResult;
    const total = parseInt(countResult.rows[0].count, 10);

    return res.status(200).json({
      data: rows,
      total,
    });
  } catch (error: any) {
    console.error("Error fetching admins:", error);
    return res
      .status(500)
      .json({ error: error?.message || "Something went wrong" });
  }
};

export const updateFos = async (req: Request, res: Response) => {
  try {
    const fos_id = req.params?.fos_id || "";

    const { first_name, last_name, email, phone, zsm_id, location } =
      req.body || {};

    if (typeof fos_id !== "string" || !validator.isValidUUID(fos_id)) {
      return res.status(400).json({ error: "invalid fos ID" });
    }

    if (!validator.isUsername(first_name) || !validator.isUsername(last_name)) {
      return res.status(400).json({ error: "invalid first or last name" });
    }

    if (!validator.isEmail(email)) {
      return res.status(400).json({ error: "invalid email" });
    }

    if (!validator.isMobilePhone(phone)) {
      return res.status(400).json({ error: "invalid phone" });
    }

    if (!validator.isValidUUID(zsm_id)) {
      return res.status(400).json({ error: "invalid zsm ID" });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const { rows, rowCount } = await pgClient.query(
      `SELECT * FROM users WHERE id = $1`,
      [fos_id],
    );

    if (!rowCount) {
      return res.status(400).json({ error: "No FOS found" });
    }

    const existingFos = rows[0];

    if (normalizedEmail !== existingFos.email || phone !== existingFos.phone) {
      const { rowCount } = await pgClient.query(
        `
    SELECT 1
    FROM users
    WHERE id != $1
      AND (email = LOWER($2) OR phone = $3)
    `,
        [fos_id, normalizedEmail, phone],
      );

      if (rowCount) {
        return res.status(400).json({
          error: "Email or phone is already in use",
        });
      }
    }

    const { rowCount: existingZsm } = await pgClient.query(
      `SELECT id FROM users WHERE id = $1 AND role = $2`,
      [zsm_id, userRoles.ZSM],
    );

    if (!existingZsm) {
      return res.status(400).json({ error: "No ZSM found" });
    }

    const updatedFields = {
      first_name: first_name || existingFos.first_name,
      last_name: last_name || existingFos.last_name,
      email: normalizedEmail || existingFos.email,
      phone: phone || existingFos.phone,
      location: location || existingFos.location,
      zsm_id: zsm_id || existingFos.zsm_id,
    };

    await pgClient.query(
      `UPDATE users 
      SET first_name = $1, last_name = $2, email = $3, phone = $4, location = $5, reporting_to = $6, updated_at = NOW()
      WHERE id = $7
      `,
      [
        updatedFields.first_name,
        updatedFields.last_name,
        updatedFields.email,
        updatedFields.phone,
        updatedFields.location,
        updatedFields.zsm_id,
        fos_id,
      ],
    );

    return res.status(200).json({ message: "FOS updated successfully" });
  } catch (error: any) {
    console.error("error updating fos:", error);
    return res
      .status(500)
      .json({ error: error?.message || "Something went wrong" });
  }
};
