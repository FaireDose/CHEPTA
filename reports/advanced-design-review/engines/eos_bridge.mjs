// Expose the reviewed CHEPTA checkout's EOS and stability tests to the Lab diagnostic.
// Input and output are one JSON value per line. No thermodynamic parameters are copied.
import { createInterface } from "node:readline";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const fromCore = relative => pathToFileURL(resolve(process.argv[2], relative)).href;
const { system } = await import(fromCore("src/index.js"));
const { tpdStability } = await import(fromCore("src/equilibrium/eos-stability.js"));
let eos;
for await (const line of createInterface({input: process.stdin})) {
  try {
    const req = JSON.parse(line);
    if (req.op === "system") {
      eos = system(req.config).eos;
      if (!eos) throw Error("A cubic equation of state is required.");
      console.log(JSON.stringify({ok:true}));
      continue;
    }
    const answer = req.op === "tpd" ? tpdStability(eos, req.T, req.P, req.x, req.phase)
                                    : eos.state(req.T, req.P, req.x, req.phase);
    console.log(JSON.stringify(answer));
  } catch (error) {
    console.log(JSON.stringify({error:error.message, code:error.code}));
  }
}
