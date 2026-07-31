import fs from 'fs';

async function run() {
  const loopId = "vloop_45f69a33-a216-44af-a58b-bd2c316c4b79";
  const runId = "vrun_722cd4f3-2ed3-4d83-8884-193c3f0f2c67";

  // Fetch the loop to get actions
  const loopRes = await fetch(`http://localhost:6300/api/verification/oversight`);
  const oversight = await loopRes.json();
  const loop = oversight.remediationLoops.find(l => l.loopId === loopId);

  // Evidence hashes from the successful run
  const evidenceMap = {
    "inspection": ["0987581d46f02b055dd71648d5796a2fd3d0560395bd9565be9c76b6be6b4313"],
    "validation": ["0987581d46f02b055dd71648d5796a2fd3d0560395bd9565be9c76b6be6b4313"],
    "measurement": ["b3342d34bfec2324d5053ef3c60c46425e6cd148c48a550c39e47e0e70c2a4f8"],
    "performance": ["19c1990bd7d391762c3e70e8cf524c617f3c690a499ff4e22f0fb1386c54a818"],
    "optimization": ["87b9b856f4b496bf6bc0ece370f02b4f9d24405cd78e68665133a4a8182e3c38"],
    "goal": ["0987581d46f02b055dd71648d5796a2fd3d0560395bd9565be9c76b6be6b4313", "b3342d34bfec2324d5053ef3c60c46425e6cd148c48a550c39e47e0e70c2a4f8", "8240a88b310160c08ecf9c8d017eca5aa734aaee8edff43e435d045889be42fd", "efc73d34504044f4497f9c331b28e17051ffd909a3b5b71fe3f3babcae87b056"]
  };

  const criteria = loop.actions.filter(a => a.status === 'pending').map(action => ({
    actionId: action.id,
    evidenceHashes: evidenceMap[action.institution] || []
  }));

  const payload = {
    actorId: "designer",
    runId,
    criteria
  };

  try {
    const res = await fetch(`http://localhost:6300/api/verification/loops/${loopId}/attempts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    console.log("REMEDIATION ATTEMPT:", JSON.stringify(data, null, 2));
  } catch(e) {
    console.error("ERROR:", e);
  }
}
run();
