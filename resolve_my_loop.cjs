const http = require('http');

async function run() {
  const loopId = "vloop_b2592a2e-be15-4d5e-9d50-28f81ed8b34a";
  const runId = "vrun_4e5e903d-d1ef-45d3-9e97-e9e187353742";
  const evidenceHash = "ca3d163bab055381827226140568f3bef7eaac187cebd76878e0b63e9e442356";

  const fetch = (...args) => import('node-fetch').then(({default: fetch}) => fetch(...args)).catch(() => {
    // Basic native fetch implementation if node-fetch fails
    return new Promise((resolve, reject) => {
      const [url, options] = args;
      const req = http.request(url, options, res => {
        let body = '';
        res.on('data', chunk => body += chunk);
        res.on('end', () => resolve({ json: () => JSON.parse(body) }));
      });
      req.on('error', reject);
      if (options && options.body) req.write(options.body);
      req.end();
    });
  });

  const oversightReq = http.request('http://localhost:6300/api/verification/oversight', { method: 'GET' }, res => {
    let data = '';
    res.on('data', chunk => data += chunk);
    res.on('end', () => {
      const oversight = JSON.parse(data);
      const loop = oversight.remediationLoops.find(l => l.loopId === loopId);
      
      const criteria = loop.actions.filter(a => a.status === 'pending').map(action => ({
        actionId: action.id,
        evidenceHashes: [evidenceHash]
      }));

      const payload = {
        actorId: "agy",
        runId,
        criteria
      };

      const attemptReq = http.request(`http://localhost:6300/api/verification/loops/${loopId}/attempts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" }
      }, res2 => {
        let data2 = '';
        res2.on('data', chunk => data2 += chunk);
        res2.on('end', () => {
          console.log("REMEDIATION ATTEMPT:", JSON.stringify(JSON.parse(data2), null, 2));
        });
      });
      attemptReq.write(JSON.stringify(payload));
      attemptReq.end();
    });
  });
  oversightReq.end();
}
run();
