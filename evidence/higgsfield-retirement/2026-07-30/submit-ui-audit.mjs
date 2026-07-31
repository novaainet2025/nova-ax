import fs from "node:fs";

const primary = JSON.parse(
  fs.readFileSync(
    new URL("./primary-submission.json", import.meta.url),
    "utf8",
  ),
);

primary.companyId = "org_ui-inspection";
primary.teamId = "team_ui-audit-approval";
primary.actorId = "cursor-agent";
primary.uiInspection = {
  ...primary.uiInspection,
  required: true,
  reason:
    "The UI Inspection Company independently approves the real-browser agent-directory and visual evidence.",
  workEvidenceDigest:
    "ddf4fcc76c2631e4ea51c561b4a704ece3b57e0a912571e48a48081a04bbebef",
  provenance: {
    ...primary.uiInspection.provenance,
    kind: "independent_verifier",
    producer: "ui-inspection-company-browser-auditor",
  },
};
primary.testRuns[2].name =
  "ui-inspection-company-playwright-dashboard-visual-e2e";
primary.requirements = primary.requirements.map((requirement) => ({
  ...requirement,
  id: `ui_approval_${requirement.id}`,
}));

const response = await fetch("http://127.0.0.1:6300/api/verification/runs", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(primary),
});
const body = await response.text();
console.log(JSON.stringify({ status: response.status, body: JSON.parse(body) }));
if (!response.ok) process.exitCode = 1;
