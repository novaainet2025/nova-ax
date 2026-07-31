#!/usr/bin/env node
/**
 * Read-only HTTP bridge for Nova-AX scope synchronization while the normal
 * NCO listener is unavailable. Responses are derived directly from nco.db.
 */
import { createServer } from "node:http";
import Database from "better-sqlite3";

const DB_PATH = "/Users/nova-ai/project/nco/db/nco.db";
const PORT = Number(process.env.REGISTRY_BRIDGE_PORT || 6299);
const db = new Database(DB_PATH, { readonly: true, fileMustExist: true });

const organizations = db.prepare(`
  SELECT id, name, is_active AS isActive
  FROM organizations
  ORDER BY id
`).all().map(row => ({ ...row, isActive: row.isActive !== 0 }));
const teams = db.prepare(`
  SELECT id, organization_id AS organizationId, name, is_active AS isActive
  FROM teams
  ORDER BY id
`).all().map(row => ({ ...row, isActive: row.isActive !== 0 }));

const server = createServer((request, response) => {
  response.setHeader("content-type", "application/json");
  if (request.method === "GET" && request.url === "/api/organizations") {
    response.end(JSON.stringify({ organizations }));
    return;
  }
  if (request.method === "GET" && request.url === "/api/teams") {
    response.end(JSON.stringify({ teams }));
    return;
  }
  response.statusCode = 503;
  response.end(JSON.stringify({
    error: "read-only registry bridge exposes only organizations and teams",
  }));
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(JSON.stringify({
    listening: true,
    port: PORT,
    source: DB_PATH,
    organizations: organizations.length,
    teams: teams.length,
  }));
});

const shutdown = () => server.close(() => {
  db.close();
  process.exit(0);
});
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
