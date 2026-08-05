import { Request, Response } from "express";
import { pgClient } from "../config/db.js";
import { userRoles } from "../utils/constants.js";
import { validator } from "../utils/validator.js";
import * as XLSX from "xlsx";

const BATCH_SIZE = 500;
const BATCH_DELAY_MS = 1500;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Parse IMEIs from an uploaded Excel/CSV file.
 * Accepts column header: imei, IMEI, or Imei.
 */
const parseImeisFromFile = (
  buffer: Buffer,
): { imeis: string[]; error?: string } => {
  try {
    const workbook = XLSX.read(buffer, { type: "buffer" });
    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const rows: Record<string, any>[] = XLSX.utils.sheet_to_json(sheet);

    if (!rows.length) {
      return { imeis: [], error: "File is empty" };
    }

    // Find the IMEI column (accept imei, IMEI, Imei)
    const firstRow = rows[0];
    const imeiKey = Object.keys(firstRow).find(
      (key) => key.toLowerCase() === "imei",
    );

    if (!imeiKey) {
      return {
        imeis: [],
        error:
          "No IMEI column found. Column header must be imei, IMEI, or Imei",
      };
    }

    const imeis = rows
      .map((row) => String(row[imeiKey] || "").trim())
      .filter((val) => val.length > 0);

    return { imeis };
  } catch (err: any) {
    return {
      imeis: [],
      error: "Failed to parse file: " + (err?.message || "Unknown error"),
    };
  }
};

/**
 * POST /shipments
 * Create a shipment with IMEIs (via JSON array or file upload).
 * Only Walnut Superadmin.
 * Status is set to IN_TRANSIT on creation.
 * Devices are inserted with status ACTIVE in batches with transactions.
 */
export const createShipment = async (req: Request, res: Response) => {
  try {
    console.log(req.body);
    const {
      warehouse_id: _warehouse_id,
      dispatch_date: _dispatch_date,
      expected_delivery: _expected_delivery,
      invoice: _invoice,
      awb_number: _awb_number,
      vehicle_number: _vehicle_number,
      tracking_number: _tracking_number,
      tracking_link: _tracking_link,
    } = req.body;

    const warehouse_id = _warehouse_id?.trim() || null;
    const dispatch_date = _dispatch_date?.trim() || null;
    const expected_delivery = _expected_delivery?.trim() || null;
    const invoice = _invoice?.trim() || null;
    const awb_number = _awb_number?.trim() || null;
    const vehicle_number = _vehicle_number?.trim() || null;
    const tracking_number = _tracking_number?.trim() || null;
    const tracking_link = _tracking_link?.trim() || null;

    if (
      !warehouse_id ||
      !dispatch_date ||
      !expected_delivery ||
      !invoice ||
      !awb_number ||
      !vehicle_number ||
      !tracking_number ||
      !tracking_link
    ) {
      return res.status(400).json({
        error: "Missing required fields",
      });
    }

    if (!validator.isValidUUID(warehouse_id)) {
      return res.status(400).json({ error: "Invalid warehouse_id format" });
    }

    if (
      !validator.isDate(dispatch_date) ||
      !validator.isDate(expected_delivery)
    ) {
      return res
        .status(400)
        .json({ error: "Invalid date format: expected YYYY-MM-DD" });
    }

    if (!validator.isValidUUID(warehouse_id)) {
      return res.status(400).json({ error: "Invalid warehouse_id format" });
    }

    // Verify warehouse exists
    const warehouseCheck = await pgClient.query(
      `SELECT id FROM warehouses WHERE id = $1`,
      [warehouse_id],
    );

    if (!warehouseCheck.rowCount) {
      return res.status(404).json({ error: "Warehouse not found" });
    }

    // Get IMEIs from file or JSON body
    let imeis: string[] = [];

    if (req.file) {
      const parsed = parseImeisFromFile(req.file.buffer);
      if (parsed.error) {
        return res.status(400).json({ error: parsed.error });
      }
      imeis = parsed.imeis;
    } else if (req.body.imeis) {
      const rawImeis =
        typeof req.body.imeis === "string"
          ? JSON.parse(req.body.imeis)
          : req.body.imeis;

      if (!Array.isArray(rawImeis) || rawImeis.length === 0) {
        return res
          .status(400)
          .json({ error: "imeis must be a non-empty array" });
      }
      imeis = rawImeis.map((i: any) => String(i).trim());
    }

    if (imeis.length === 0) {
      return res.status(400).json({
        error:
          "No IMEIs provided. Send an array or upload a file with an IMEI column.",
      });
    }

    // --- VALIDATION STEP 1: Check for invalid IMEI format ---
    const invalidImeis: string[] = [];
    const validImeis: string[] = [];

    for (const imei of imeis) {
      if (/^\d{15}$/.test(imei)) {
        validImeis.push(imei);
      } else {
        invalidImeis.push(imei);
      }
    }

    if (invalidImeis.length > 0) {
      return res.status(400).json({
        error: "Some IMEIs have invalid format (must be 15 digits)",
        invalid_imeis: invalidImeis,
      });
    }

    // --- VALIDATION STEP 2: Check for duplicates within the uploaded list ---
    const seen = new Set<string>();
    const duplicates: string[] = [];

    for (const imei of validImeis) {
      if (seen.has(imei)) {
        if (!duplicates.includes(imei)) {
          duplicates.push(imei);
        }
      } else {
        seen.add(imei);
      }
    }

    if (duplicates.length > 0) {
      return res.status(400).json({
        error: "Duplicate IMEIs found in the uploaded list",
        duplicate_imeis: duplicates,
      });
    }

    const uniqueImeis = Array.from(seen);

    // --- VALIDATION STEP 3: Bulk check if any IMEI already exists in the system ---
    // Check in chunks to avoid exceeding query parameter limits
    const existingImeis: string[] = [];

    for (let i = 0; i < uniqueImeis.length; i += BATCH_SIZE) {
      const batch = uniqueImeis.slice(i, i + BATCH_SIZE);
      const placeholders = batch.map((_, idx) => `$${idx + 1}`).join(", ");

      const { rows } = await pgClient.query(
        `SELECT imei FROM devices WHERE imei IN (${placeholders})`,
        batch,
      );

      for (const row of rows) {
        existingImeis.push(row.imei);
      }
    }

    if (existingImeis.length > 0) {
      return res.status(400).json({
        error: "These IMEIs already exist in the system",
        existing_imeis: existingImeis,
      });
    }

    // --- ALL VALIDATIONS PASSED: Create shipment and insert devices ---

    // Create shipment with status IN_TRANSIT
    const { rows: shipmentRows } = await pgClient.query(
      `INSERT INTO shipments 
        (warehouse_id, count, dispatch_date, expected_delivery, invoice, status, awb_number, vehicle_number, tracking_number, tracking_link)
       VALUES ($1, $2, $3, $4, $5, 'IN_TRANSIT', $6, $7, $8, $9)
       RETURNING *`,
      [
        warehouse_id,
        uniqueImeis.length,
        dispatch_date,
        expected_delivery,
        invoice?.trim() || null,
        awb_number?.trim() || null,
        vehicle_number?.trim() || null,
        tracking_number?.trim() || null,
        tracking_link?.trim() || null,
      ],
    );

    const shipment = shipmentRows[0];

    // Insert devices in batches with transaction per batch
    let insertedCount = 0;

    for (let i = 0; i < uniqueImeis.length; i += BATCH_SIZE) {
      const batch = uniqueImeis.slice(i, i + BATCH_SIZE);

      const client = await pgClient.connect();
      try {
        await client.query("BEGIN");

        // Build bulk insert query for this batch
        const values: string[] = [];
        const params: any[] = [];

        batch.forEach((imei, idx) => {
          const offset = idx * 4;
          values.push(
            `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4})`,
          );
          params.push(imei, shipment.id, warehouse_id, "ACTIVE");
        });

        await client.query(
          `INSERT INTO devices (imei, shipment_id, warehouse_id, status) VALUES ${values.join(", ")}`,
          params,
        );

        await client.query("COMMIT");
        insertedCount += batch.length;
      } catch (batchError: any) {
        await client.query("ROLLBACK");

        // Rollback the shipment since device insertion failed
        await pgClient.query(`DELETE FROM shipments WHERE id = $1`, [
          shipment.id,
        ]);
        // Clean up any previously inserted devices from earlier batches
        await pgClient.query(`DELETE FROM devices WHERE shipment_id = $1`, [
          shipment.id,
        ]);

        return res.status(500).json({
          error: "Failed to insert devices. Shipment has been rolled back.",
          detail: batchError?.message || "Batch insert failed",
          failed_at_batch: Math.floor(i / BATCH_SIZE) + 1,
        });
      } finally {
        client.release();
      }

      // Delay between batches (skip delay for the last batch)
      if (i + BATCH_SIZE < uniqueImeis.length) {
        await sleep(BATCH_DELAY_MS);
      }
    }

    return res.status(201).json({
      message: "Shipment created successfully",
      shipment,
      devices_inserted: insertedCount,
    });
  } catch (error: any) {
    console.error("Error creating shipment:", error);
    return res
      .status(500)
      .json({ error: error?.message || "Something went wrong" });
  }
};

/**
 * GET /shipments
 * List shipments - all for SA, scoped to warehouse for ZSM.
 */
export const listShipments = async (req: Request, res: Response) => {
  try {
    const { role, id } = req.user;
    const page = Number(req.query.page) || 1;
    const limit = Number(req.query.limit) || 10;
    const offset = (page - 1) * limit;
    const status =
      typeof req.query.status === "string" ? req.query.status.trim() : "";
    const warehouse_id =
      typeof req.query.warehouse_id === "string"
        ? req.query.warehouse_id.trim()
        : "";

    const whereConditions: string[] = [];
    const queryParams: any[] = [];

    // ZSM can only see shipments for their assigned warehouses
    if (role === userRoles.ZSM) {
      whereConditions.push(
        `s.warehouse_id IN (SELECT id FROM warehouses WHERE zsm_id = $${queryParams.length + 1})`,
      );
      queryParams.push(id);
    }

    if (status) {
      whereConditions.push(`s.status = $${queryParams.length + 1}`);
      queryParams.push(status);
    }

    if (warehouse_id && validator.isValidUUID(warehouse_id)) {
      whereConditions.push(`s.warehouse_id = $${queryParams.length + 1}`);
      queryParams.push(warehouse_id);
    }

    const whereClause = whereConditions.length
      ? `WHERE ${whereConditions.join(" AND ")}`
      : "";

    const countQuery = `SELECT COUNT(*) FROM shipments s ${whereClause}`;

    const dataQuery = `
      SELECT s.*, w.name as warehouse_name, w.city as warehouse_city
      FROM shipments s
      LEFT JOIN warehouses w ON s.warehouse_id = w.id
      ${whereClause}
      ORDER BY s.created_at DESC
      LIMIT $${queryParams.length + 1}
      OFFSET $${queryParams.length + 2}
    `;

    queryParams.push(limit, offset);

    const [dataResult, countResult] = await Promise.all([
      pgClient.query(dataQuery, queryParams),
      pgClient.query(countQuery, queryParams.slice(0, -2)),
    ]);

    return res.status(200).json({
      data: dataResult.rows,
      total: parseInt(countResult.rows[0].count, 10),
      page,
      limit,
    });
  } catch (error: any) {
    console.error("Error listing shipments:", error);
    return res
      .status(500)
      .json({ error: error?.message || "Something went wrong" });
  }
};

/**
 * GET /shipments/:shipment_id
 * Get a single shipment with its devices.
 */
export const getShipmentById = async (req: Request, res: Response) => {
  try {
    const { role, id } = req.user;
    const shipment_id = req.params.shipment_id;

    if (!shipment_id || !validator.isValidUUID(shipment_id)) {
      return res.status(400).json({ error: "Invalid shipment_id" });
    }

    const { rows, rowCount } = await pgClient.query(
      `SELECT s.*, w.name as warehouse_name, w.city as warehouse_city
       FROM shipments s
       LEFT JOIN warehouses w ON s.warehouse_id = w.id
       WHERE s.id = $1`,
      [shipment_id],
    );

    if (!rowCount) {
      return res.status(404).json({ error: "Shipment not found" });
    }

    const shipment = rows[0];

    // ZSM can only view shipments for their assigned warehouse
    if (role === userRoles.ZSM) {
      const warehouseCheck = await pgClient.query(
        `SELECT id FROM warehouses WHERE id = $1 AND zsm_id = $2`,
        [shipment.warehouse_id, id],
      );
      if (!warehouseCheck.rowCount) {
        return res.status(403).json({
          error: "Access denied: Shipment not in your assigned warehouse",
        });
      }
    }

    // Fetch devices in this shipment
    const devices = await pgClient.query(
      `SELECT id, imei, status FROM devices WHERE shipment_id = $1 ORDER BY created_at`,
      [shipment_id],
    );

    return res.status(200).json({
      shipment,
      devices: devices.rows,
      device_count: devices.rowCount,
    });
  } catch (error: any) {
    console.error("Error fetching shipment:", error);
    return res
      .status(500)
      .json({ error: error?.message || "Something went wrong" });
  }
};

/**
 * PATCH /shipments/:shipment_id/receive
 * Update shipment status to RECEIVED with received_devices count and received_at date.
 */
export const receiveShipment = async (req: Request, res: Response) => {
  try {
    const shipment_id = req.params.shipment_id;
    const { received_devices, received_at } = req.body;

    if (!shipment_id || !validator.isValidUUID(shipment_id)) {
      return res.status(400).json({ error: "Invalid shipment_id" });
    }

    if (received_devices === undefined || received_devices === null) {
      return res.status(400).json({ error: "received_devices is required" });
    }

    const receivedCount = Number(received_devices);
    if (isNaN(receivedCount) || receivedCount < 0) {
      return res
        .status(400)
        .json({ error: "received_devices must be a non-negative number" });
    }

    const { rows, rowCount } = await pgClient.query(
      `SELECT * FROM shipments WHERE id = $1`,
      [shipment_id],
    );

    if (!rowCount) {
      return res.status(404).json({ error: "Shipment not found" });
    }

    const shipment = rows[0];

    if (shipment.status !== "IN_TRANSIT") {
      return res.status(400).json({
        error: "Only shipments with status IN_TRANSIT can be received",
      });
    }

    // ZSM can only receive shipments for their assigned warehouse
    const { role, id } = req.user;
    if (role === userRoles.ZSM) {
      const warehouseCheck = await pgClient.query(
        `SELECT id FROM warehouses WHERE id = $1 AND zsm_id = $2`,
        [shipment.warehouse_id, id],
      );
      if (!warehouseCheck.rowCount) {
        return res.status(403).json({
          error: "Access denied: Shipment not in your assigned warehouse",
        });
      }
    }

    const receivedDate = received_at || new Date().toISOString();

    await pgClient.query(
      `UPDATE shipments 
       SET status = 'RECEIVED', received_devices = $1, received_at = $2, updated_at = NOW()
       WHERE id = $3`,
      [receivedCount, receivedDate, shipment_id],
    );

    return res.status(200).json({
      message: "Shipment received successfully",
      shipment_id,
      status: "RECEIVED",
      received_devices: receivedCount,
      received_at: receivedDate,
    });
  } catch (error: any) {
    console.error("Error receiving shipment:", error);
    return res
      .status(500)
      .json({ error: error?.message || "Something went wrong" });
  }
};
