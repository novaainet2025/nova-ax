import { writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DIR } from "./build-submission.mjs";

const payload = JSON.parse(readFileSync(join(DIR, "submission-payload.json"), "utf8"));

let status, body;
try {
  const res = await fetch("http://localhost:6300/api/verification/runs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  status = res.status;
  body = await res.json();
} catch (e) {
  status = 0;
  body = { error: String(e.message || e) };
}

writeFileSync(join(DIR, "submit-log.json"), JSON.stringify({ httpStatus: status, body }, null, 2));
console.log("HTTP", status);
console.log(JSON.stringify(body, null, 2));
