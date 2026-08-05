import test from "node:test";
import assert from "node:assert/strict";
import {
  UI_E2E_TEAM_ID,
  UI_INSPECTION_TEAM_DEFINITIONS,
  UI_INSPECTION_ORGANIZATION_ID,
  UI_VISUAL_DESIGN_TEAM_ID,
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
  }, {
    // 이미 정적 멤버가 박혀 있는 UI 팀. 부팅 동기화가 이 행을 지우면 안 된다.
    id: UI_E2E_TEAM_ID,
    organizationId: "org_ui-inspection",
    name: "legacy e2e",
    description: null,
    color: null,
    lead: "codex",
    isAlwaysOn: true,
    isActive: true,
    status: "idle",
    members: [{ type: "provider", ref: "codex" }, { type: "provider", ref: "opencode" }],
  }];
  const calls: Array<{ method: string; path: string }> = [];
  const providerPolicies = new Map<string, Record<string, unknown>>();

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
    if (method === "PUT" && url.pathname.endsWith("/provider-policy")) {
      providerPolicies.set(url.pathname, body);
      return Response.json({ policy: { policy: body, version: 1 } });
    }
    if (method === "GET" && url.pathname.endsWith("/provider-policy")) {
      const policy = providerPolicies.get(url.pathname);
      return policy
        ? Response.json({ policy: { policy, version: 1 } })
        : Response.json({ error: "not found" }, { status: 404 });
    }
    if (method === "GET" && url.pathname.endsWith("/provider-assignment")) {
      const policyPath = url.pathname.replace(/\/provider-assignment$/, "/provider-policy");
      return providerPolicies.has(policyPath)
        ? Response.json({ assignment: {
          assignmentId: `assignment:${url.pathname}`,
          status: "assigned",
          primaryProviderId: "pc-local-provider",
          providerIds: ["pc-local-provider"],
        } })
        : Response.json({ error: "not found" }, { status: 404 });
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
  assert.ok(UI_INSPECTION_TEAM_DEFINITIONS.every(
    (definition) => !("lead" in definition) && !("members" in definition),
  ));
  // 기본값은 보존이다. 서버 부팅 한 번이 원장의 정적 멤버 행을 지워서는 안 된다.
  const seededTeam = teams.find((team) => team.id === UI_E2E_TEAM_ID);
  assert.deepEqual(
    (seededTeam.members ?? []).map((member: any) => member.ref),
    ["codex", "opencode"],
    "boot sync must not delete existing provider members by default",
  );
  assert.equal(seededTeam.lead, "codex", "boot sync must not clear team lead by default");
  assert.equal(
    calls.filter((call) => call.method === "DELETE" && call.path.endsWith("/members")).length,
    0,
  );
  assert.ok(first
    .find((organization) => organization.id === UI_INSPECTION_ORGANIZATION_ID)
    ?.teams.every((team) => team.providerAssignmentStale === false));

  const createsBefore = calls.filter((call) => call.method === "POST").length;
  const second = await ensureKoreanUiInspectionDirectory("http://nco.test", fakeFetch);
  assert.equal(calls.filter((call) => call.method === "POST").length, createsBefore);
  assert.equal(
    second.find((organization) => organization.id === UI_INSPECTION_ORGANIZATION_ID)?.teams.length,
    UI_INSPECTION_TEAM_DEFINITIONS.length,
  );
  // UI 9팀 + UI 조직 + Nova-AX 조직. Nova-AX 팀 정책은 원장에 실재하는 팀에만 쓴다.
  assert.equal(providerPolicies.size, UI_INSPECTION_TEAM_DEFINITIONS.length + 2);

  // 배정 후보를 좁히는 requiredCapabilities 는 비어 있어야 한다. 단일 provider 만 가진
  // 역량(visual·tool-use)이 required 로 남으면 그 provider 가 offline 인 순간 팀이
  // 영구 unassignable 이 되고 enforce 모드에서 팀 작업이 409 로 차단된다.
  for (const [path, policy] of providerPolicies) {
    assert.deepEqual(
      policy.requiredCapabilities,
      [],
      `${path} must not narrow the eligible provider set`,
    );
    assert.ok(
      Array.isArray(policy.preferredCapabilities)
      && (policy.preferredCapabilities as string[]).length > 0,
      `${path} must keep its domain capabilities as preferences`,
    );
  }
  const uiVisual = providerPolicies.get(`/api/teams/${UI_VISUAL_DESIGN_TEAM_ID}/provider-policy`);
  assert.ok((uiVisual?.preferredCapabilities as string[]).includes("visual"));

  // 명시적으로 켰을 때만 정적 멤버를 회수한다.
  process.env.AX_UI_TEAM_MEMBER_CLEANUP = "1";
  try {
    await ensureKoreanUiInspectionDirectory("http://nco.test", fakeFetch);
  } finally {
    delete process.env.AX_UI_TEAM_MEMBER_CLEANUP;
  }
  const cleaned = teams.find((team) => team.id === UI_E2E_TEAM_ID);
  assert.equal((cleaned.members ?? []).length, 0);
  assert.equal(cleaned.lead, null);
});
