import { Request, Response } from "express";
import { pgClient } from "../config/db.js";
import { userRoles } from "../utils/constants.js";
import { validator } from "../utils/validator.js";

export const createWarehouse = async (req: Request, res: Response) => {
  try {
    const {
      name: _name,
      address: _address,
      area: _area,
      city: _city,
      state: _state,
    } = req.body;

    const name = _name?.trim();
    const address = _address?.trim();
    const area = _area?.trim();
    const city = _city?.trim();
    const state = _state?.trim();

    if (!name || !address || !area || !city || !state) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    const { rows } = await pgClient.query(
      `INSERT INTO warehouses (name, address, area, city, state) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [name, address, area, city, state],
    );

    return res
      .status(201)
      .json({ message: "Warehouse created successfully", warehouse: rows[0] });
  } catch (error: any) {
    return res
      .status(500)
      .json({ error: error?.message || "Something went wrong" });
  }
};

export const listWarehouses = async (req: Request, res: Response) => {
  const { role, id } = req.user;
  try {
    // const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const page = Number(req.query.page) || 1;
    const limit = Number(req.query.limit) || 10;
    const offset = (page - 1) * limit;

    const baseQuery = `SELECT w.*, u.first_name, u.last_name, u.email FROM warehouses w 
                       LEFT JOIN users u 
                       ON w.zsm_id = u.id`;

    const whereCondition = [];
    const queryParams = [];

    if (role === userRoles.ZSM) {
      whereCondition.push(`w.zsm_id = $${queryParams.length + 1}`);
      queryParams.push(id);
    }

    const whereClause = whereCondition.length
      ? `WHERE ${whereCondition.join(" AND ")}`
      : "";
    const countQuery = `SELECT COUNT(*) FROM warehouses w ${whereClause}`;

    const finalQuery = `${baseQuery} ${whereClause}
                         ORDER BY w.updated_at 
                         LIMIT $${queryParams.length + 1} 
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
    console.error("Error fetching warehouses:", error);
    return res
      .status(500)
      .json({ error: error?.message || "Something went wrong" });
  }
};

export const updateWarehouse = async (req: Request, res: Response) => {
  try {
    const warehouse_id = req.params?.warehouse_id || "";

    const {
      name: _name,
      address: _address,
      area: _area,
      city: _city,
      state: _state,
    } = req.body;

    if (
      typeof warehouse_id !== "string" ||
      !validator.isValidUUID(warehouse_id)
    ) {
      return res.status(400).json({ error: "invalid warehouse_id" });
    }

    const name = _name?.trim();
    const address = _address?.trim();
    const area = _area?.trim();
    const city = _city?.trim();
    const state = _state?.trim();

    const { rows, rowCount } = await pgClient.query(
      `SELECT * FROM warehouses WHERE id = $1`,
      [warehouse_id],
    );

    if (!rowCount) {
      return res.status(400).json({ error: "No warehouse found" });
    }

    const existingWarehouse = rows[0];

    const updatedFields = {
      name: name || existingWarehouse.name,
      address: address || existingWarehouse.address,
      area: area || existingWarehouse.area,
      city: city || existingWarehouse.city,
      state: state || existingWarehouse.state,
    };

    await pgClient.query(
      `UPDATE warehouses
      SET name = $1, address = $2, area = $3, city = $4, state = $5, updated_at = NOW()
      WHERE id = $6 
    `,
      [
        updatedFields.name,
        updatedFields.address,
        updatedFields.area,
        updatedFields.city,
        updatedFields.state,
        warehouse_id,
      ],
    );

    return res.status(200).json({ message: "Warehouse updated successfully" });
  } catch (error: any) {
    console.error("Error updating warehouse:", error);
    return res
      .status(500)
      .json({ error: error?.message || "Something went wrong" });
  }
};
