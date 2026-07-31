import test from "node:test";
import assert from "node:assert/strict";
import {
  UI_E2E_TEAM_ID,
  UI_INSPECTION_TEAM_DEFINITIONS,
  UI_INSPECTION_ORGANIZATION_ID,
  ensureKoreanUiInspectionDirectory,
} from "./organization-directory.js";

test("Korean Nova-AX names and the expanded UI company are idempotently ensured", async () => {
  const organizations: any[] = [{
    id: "org_nova-ax",
    name: "NOVA AX Group",
    manager: "commander",
    isAlwaysOn: true,
    isActive: true,
  }];
  const teams: any[] = [{
    id: "team_governance-officer",
    organizationId: "org_nova-ax",
    name: "Governance Officer",
    description: null,
    color: null,
    lead: "cursor-agent",
    isAlwaysOn: true,
    isActive: true,
    status: "idle",
  }];
  const calls: Array<{ method: string; path: string }> = [];

  const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input : input.url);
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    calls.push({ method, path: url.pathname });

    if (method === "GET" && url.pathname === "/api/organizations") {
      return Response.json({ organizations });
    }
    if (method === "GET" && url.pathname === "/api/teams") {
      return Response.json({ teams });
    }
    if (method === "PATCH" && url.pathname.startsWith("/api/organizations/")) {
      const id = url.pathname.split("/").at(-1);
      Object.assign(organizations.find((item) => item.id === id), body);
      return Response.json({ ok: true });
    }
    if ((method === "POST" || method === "DELETE") && url.pathname.endsWith("/members")) {
      const id = url.pathname.split("/").at(-2);
      const team = teams.find((item) => item.id === id);
      const memberKeys = new Set((team.members ?? []).map((member: any) => `${member.type}:${member.ref}`));
      if (method === "POST") {
        for (const member of body.members ?? []) memberKeys.add(`${member.type}:${member.ref}`);
      } else {
        for (const member of body.members ?? []) memberKeys.delete(`${member.type}:${member.ref}`);
      }
      team.members = [...memberKeys].map((key) => {
        const [type, ...rest] = String(key).split(":");
        return { type, ref: rest.join(":") };
      });
      return Response.json({ ok: true });
    }
    if (method === "PATCH" && url.pathname.startsWith("/api/teams/")) {
      const id = url.pathname.split("/").at(-1);
      Object.assign(teams.find((item) => item.id === id), body);
      return Response.json({ ok: true });
    }
    if (method === "POST" && url.pathname === "/api/organizations") {
      organizations.push({
        id: `org_${body.slug}`,
        name: body.name,
        manager: body.manager,
        isAlwaysOn: body.isAlwaysOn,
        isActive: body.isActive,
      });
      return Response.json({ organization: organizations.at(-1) }, { status: 201 });
    }
    if (method === "POST" && url.pathname === "/api/teams") {
      teams.push({
        id: `team_${body.slug}`,
        organizationId: body.organizationId,
        name: body.name,
        description: body.description,
        color: body.color,
        lead: body.lead,
        isAlwaysOn: body.isAlwaysOn,
        isActive: body.isActive,
        status: "idle",
        members: body.members ?? [],
      });
      return Response.json({ team: teams.at(-1) }, { status: 201 });
    }
    return Response.json({ error: "not found" }, { status: 404 });
  }) as typeof fetch;

  const first = await ensureKoreanUiInspectionDirectory("http://nco.test", fakeFetch);
  assert.equal(organizations.find((item) => item.id === "org_nova-ax")?.name, "노바 AX 회사");
  assert.equal(teams.find((item) => item.id === "team_governance-officer")?.name, "거버넌스 감사팀");
  assert.ok(organizations.some((item) => item.id === UI_INSPECTION_ORGANIZATION_ID));
  assert.ok(teams.some((item) => item.id === UI_E2E_TEAM_ID));
  assert.deepEqual(first.map((organization) => organization.name), ["노바 AX 회사", "UI회사"]);
  assert.equal(
    first.find((organization) => organization.id === UI_INSPECTION_ORGANIZATION_ID)?.teams.length,
    UI_INSPECTION_TEAM_DEFINITIONS.length,
  );
  assert.deepEqual(
    first.find((organization) => organization.id === UI_INSPECTION_ORGANIZATION_ID)
      ?.teams.map((team) => team.name),
    UI_INSPECTION_TEAM_DEFINITIONS.map((team) => team.name),
  );

  const createsBefore = calls.filter((call) => call.method === "POST").length;
  const second = await ensureKoreanUiInspectionDirectory("http://nco.test", fakeFetch);
  assert.equal(calls.filter((call) => call.method === "POST").length, createsBefore);
  assert.equal(
    second.find((organization) => organization.id === UI_INSPECTION_ORGANIZATION_ID)?.teams.length,
    UI_INSPECTION_TEAM_DEFINITIONS.length,
  );
});
