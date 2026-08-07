import { Request, Response } from "express";
import { pgClient } from "../config/db.js";
import bcrypt from "bcrypt";
import { validator } from "../utils/validator.js";
import { userRoles } from "../utils/constants.js";

export const createZsm = async (req: Request, res: Response) => {
  const { role: _role, id } = req.user;
  try {
    const {
      employee_id,
      first_name,
      last_name,
      email,
      phone,
      password,
      warehouse_ids,
      location,
    } = req.body || {};

    if (
      !employee_id ||
      !first_name ||
      !last_name ||
      !email ||
      !phone ||
      !password ||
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

    if (warehouse_ids) {
      if (
        !Array.isArray(warehouse_ids) ||
        warehouse_ids.some((id) => !validator.isValidUUID(id))
      ) {
        return res.status(400).json({
          error: "Invalid warehouse_ids",
        });
      }

      const { rowCount } = await pgClient.query(
        `
  SELECT id
  FROM warehouses
  WHERE id = ANY($1::uuid[])
    AND zsm_id IS NULL
  `,
        [warehouse_ids],
      );

      if (rowCount !== warehouse_ids?.length) {
        return res.status(400).json({
          error: "One or more warehouses do not exist or are already assigned",
        });
      }
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const { rows } = await pgClient.query(
      `INSERT INTO users (employee_id, first_name, last_name, email, phone, password, role, created_by, location) 
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id, employee_id, first_name, last_name, email, phone, password, role, location, status, created_at, updated_at`,
      [
        employee_id,
        first_name,
        last_name,
        normalizedEmail,
        phone,
        hashedPassword,
        userRoles.ZSM,
        id,
        location,
      ],
    );

    const user = rows[0];

    await pgClient.query(
      `
  UPDATE warehouses
  SET zsm_id = $1 AND updated_at = NOW()
  WHERE id = ANY($2::uuid[])
  `,
      [user.id, warehouse_ids],
    );

    return res.status(201).json({ message: "ZSM created successfully" });
  } catch (error: any) {
    console.error("error creating user", error);
    return res
      .status(500)
      .json({ error: error?.message || "Something went wrong" });
  }
};

export const listZsms = async (req: Request, res: Response) => {
  try {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const page = Number(req.query.page) || 1;
    const limit = Number(req.query.limit) || 10;
    const offset = (page - 1) * limit;

    const baseQuery = `
SELECT
    u.id,
    u.employee_id,
    u.first_name,
    u.last_name,
    u.location,
    u.email,
    u.phone,
    u.status,
    u.created_at,
    u.updated_at,
    ARRAY_REMOVE(ARRAY_AGG(w.id), NULL) AS warehouse_ids,
    ARRAY_REMOVE(ARRAY_AGG(w.name), NULL) AS warehouses
FROM users u
LEFT JOIN warehouses w
ON u.id = w.zsm_id
`;

    const whereCondition = [`role=$1`];
    const queryParams: (string | number)[] = [userRoles.ZSM];

    if (q) {
      whereCondition.push(`(u.first_name ILIKE $${queryParams.length + 1} OR u.last_name ILIKE $${queryParams.length + 1} OR u.employee_id ILIKE $${queryParams.length + 1}
            OR u.email ILIKE $${queryParams.length + 1}
            OR u.phone ILIKE $${queryParams.length + 1})
            `);
      queryParams.push(`%${q}%`);
    }

    const whereClause = `WHERE ` + whereCondition.join(" AND ");
    const countQuery = `SELECT COUNT(*) FROM users u ${whereClause}`;

    const finalQuery = `
        ${baseQuery} 
        ${whereClause} 
         GROUP BY u.id
        ORDER BY u.updated_at DESC LIMIT $${queryParams.length + 1} 
        OFFSET $${queryParams.length + 2}
       `;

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

export const updateZsm = async (req: Request, res: Response) => {
  try {
    const zsm_id = req.params?.zsm_id || "";
    const { first_name, last_name, email, phone, warehouse_ids, location } =
      req.body || {};

    if (typeof zsm_id !== "string" || !validator.isValidUUID(zsm_id)) {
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

    if (warehouse_ids) {
      if (
        !Array.isArray(warehouse_ids) ||
        warehouse_ids.some((id) => !validator.isValidUUID(id))
      ) {
        return res.status(400).json({
          error: "Invalid warehouse_ids",
        });
      }

      const { rowCount } = await pgClient.query(
        `
 SELECT id
FROM warehouses
WHERE id = ANY($1::uuid[])
  AND (zsm_id IS NULL OR zsm_id = $2);
  `,
        [warehouse_ids, zsm_id],
      );

      if (rowCount !== warehouse_ids?.length) {
        return res.status(400).json({
          error: "One or more warehouses do not exist or are already assigned",
        });
      }
    }

    const normalizedEmail = email.trim().toLowerCase();

    const { rows, rowCount } = await pgClient.query(
      `SELECT * FROM users WHERE id = $1`,
      [zsm_id],
    );

    if (!rowCount) {
      return res.status(400).json({ error: "No FOS found" });
    }

    const existingZsm = rows[0];

    if (normalizedEmail !== existingZsm.email || phone !== existingZsm.phone) {
      const { rowCount } = await pgClient.query(
        `
    SELECT 1
    FROM users
    WHERE id != $1
      AND (email = LOWER($2) OR phone = $3)
    `,
        [zsm_id, normalizedEmail, phone],
      );

      if (rowCount) {
        return res.status(400).json({
          error: "Email or phone is already in use",
        });
      }
    }

    const updatedFields = {
      first_name: first_name || existingZsm.first_name,
      last_name: last_name || existingZsm.last_name,
      email: normalizedEmail || existingZsm.email,
      phone: phone || existingZsm.phone,
      location: location || existingZsm.location,
    };

    await pgClient.query(
      `UPDATE users 
      SET first_name = $1, last_name = $2, email = $3, phone = $4, location = $5, updated_at = NOW()
      WHERE id = $6
      `,
      [
        updatedFields.first_name,
        updatedFields.last_name,
        updatedFields.email,
        updatedFields.phone,
        updatedFields.location,
        zsm_id,
      ],
    );

    await pgClient.query(
      `
    UPDATE warehouses
    SET zsm_id = NULL
    WHERE zsm_id = $1
    `,
      [zsm_id],
    );

    await pgClient.query(
      `
      UPDATE warehouses
      SET zsm_id = $1
      WHERE id = ANY($2::uuid[])
      `,
      [zsm_id, warehouse_ids],
    );

    return res.status(200).json({ message: "ZSM updated successfully" });
  } catch (error: any) {
    return res
      .status(500)
      .json({ error: error?.message || "Something went wrong" });
  }
};
