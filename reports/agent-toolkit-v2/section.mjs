// Build a CHEPTA request for a section of an existing flowsheet.
// Node 22+. Read USAGE below. The generated request goes to stdout.
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';

const USAGE = 'node section.mjs --chepta DIR --request FILE (--result FILE | --boundaries FILE) --block ID [--block ID ...] [--state TP|PH] [--verify]';
const read = path => JSON.parse(readFileSync(path, 'utf8'));
function requireValue(ok, message) {
  if (!ok) throw new Error(message);
}

async function main() {
  const {values: a} = parseArgs({options: {
    chepta: {type:'string'}, request: {type:'string'}, result: {type:'string'}, boundaries:{type:'string'},
    block:{type:'string', multiple:true}, state:{type:'string', default:'TP'}, help:{type:'boolean'}, verify:{type:'boolean'}
  }});
  if (a.help) return console.log(USAGE);
  requireValue(a.chepta && a.request && a.block?.length && Boolean(a.result) !== Boolean(a.boundaries), USAGE);
  requireValue(['TP','PH'].includes(a.state), 'state must be TP or PH');
  const request = read(a.request);
  const fs = request.input?.flowsheet;
  requireValue(request.capability === 'solve_flowsheet' && fs, 'requires a solve_flowsheet request with input.flowsheet');
  requireValue(!fs.designSpecs?.length && !fs.sensitivity?.length,
    'Coupled design specifications or sweeps need an explicit fixed operating-point variant first.');
  const ids = new Set(a.block);
  const byId = new Map(fs.blocks.map(b => [b.id, b]));
  for (const id of ids) requireValue(byId.has(id), 'Unknown block: ' + id);
  const result = a.result && read(a.result);
  if (result) {
    const {hash64} = await import(pathToFileURL(resolve(a.chepta,'src/api/hash.js')).href);
    requireValue(result.outcome === 'ok' && result.capability === request.capability &&
      result.reproduction?.input_hash === hash64({capability:request.capability, input:request.input}),
      'Need a successful full result with the matching CHEPTA input hash.');
  }
  requireValue(!a.verify || result, '--verify needs the original full result');
  const paper = a.boundaries && read(a.boundaries);
  const blocks = fs.blocks.filter(b => ids.has(b.id));
  const used = new Set(byId.keys());
  function endpoint(prefix) {
    let n = 1;
    while (used.has(prefix + n)) n++;
    used.add(prefix+n);
    return prefix+n;
  }
  function incoming(id) {
    if (paper) {
      const entry = paper.material?.[id];
      requireValue(entry?.source && entry.spec, 'Missing cited inlet specification for ' + id);
      return entry.spec;
    }
    const s = result.value.streams[id];
    const key = a.state === 'PH' ? 'H_kW' : 'T_K';
    requireValue(s?.flow_kmol_h && Number.isFinite(s.P_kPa) && Number.isFinite(s[key]), 'Unavailable boundary state for '+id);
    return {flow_kmol_h:s.flow_kmol_h, P_kPa:s.P_kPa, [key]:s[key]};
  }
  const streams = [];
  for (const edge of fs.streams) {
    const source = edge.from.split('.')[0], sink = edge.to.split('.')[0];
    const insideFrom = ids.has(source), insideTo = ids.has(sink);
    if (insideFrom && insideTo) { streams.push(edge); continue; }
    if (!insideFrom && !insideTo) continue;
    const cut = {...edge};
    delete cut.tear;
    delete cut.guess;
    if (insideTo) {
      const id = endpoint('BoundaryFeed');
      blocks.push({id, type:'feed', spec:incoming(edge.id)});
      cut.from = id + '.out';
    } else {
      const id = endpoint('BoundaryProduct');
      blocks.push({id, type:'product'});
      cut.to = id + '.in';
    }
    streams.push(cut);
  }
  const energyStreams = [];
  for (const q of fs.energyStreams ?? []) {
    if (!ids.has(q.to)) continue; // Heat supplied to an external consumer is now a reported block duty.
    if (!q.from || ids.has(q.from)) { energyStreams.push(q); continue; }
    const duty = result ? result.value.energy?.[q.id]?.duty_kW : paper.energy?.[q.id]?.duty_kW;
    requireValue(Number.isFinite(duty) && (result || paper.energy[q.id].source), 'Missing cited boundary duty for '+q.id);
    energyStreams.push({id:q.id, to:q.to, duty_kW:duty});
  }
  const section = {...fs, blocks, streams};
  if (fs.energyStreams) section.energyStreams = energyStreams;
  // A tear marker can become acyclic when a loop is cut. Retain markers only on cycles.
  const links = [...streams.map(s => [s.from.split('.')[0], s.to.split('.')[0]]),
                 ...energyStreams.filter(q => q.from).map(q => [q.from, q.to])];
  function reaches(start, end) {
    const queue = [start], seen = new Set();
    while (queue.length) {
      const here = queue.pop();
      if (here === end) return true;
      if (seen.has(here)) continue;
      seen.add(here);
      for (const [from,to] of links) if (from === here) queue.push(to);
    }
    return false;
  }
  for (const edge of [...streams, ...energyStreams]) {
    if (edge.tear && !reaches(edge.to.split('.')[0], edge.from?.split('.')[0])) {
      delete edge.tear;
      delete edge.guess;
    }
  }
  const generated = {...request, input:{...request.input, flowsheet:section}};
  if (a.verify) {
    const replay = spawnSync(process.execPath,[resolve(a.chepta,'bin/chepta.mjs'),'request','-'],{
      input:JSON.stringify(generated), encoding:'utf8', maxBuffer:128*1024*1024
    });
    if (replay.error) throw replay.error;
    const observed = JSON.parse(replay.stdout);
    requireValue(observed.outcome === 'ok', 'Section replay: '+observed.outcome+' '+(observed.error?.message ?? ''));
    function compare(old, value, path) {
      if (old === null && value === null) return;
      requireValue(Number.isFinite(old) && Number.isFinite(value) &&
        Math.abs(old-value) <= 1e-8 + 1e-7*Math.max(Math.abs(old),Math.abs(value)),
        'Replay differs at '+path+' (original '+old+', replay '+value+'). Check the boundary state.');
    }
    for (const {id} of streams) {
      const old = result.value.streams[id], current = observed.value.streams[id];
      requireValue(old && current, 'Missing stream '+id);
      for (const field of ['T_K','P_kPa','H_kW','VF']) compare(old[field],current[field],id+'.'+field);
      for (const component of fs.components) compare(old.flow_kmol_h[component], current.flow_kmol_h[component],id+'.'+component);
      requireValue(old.phases.length === current.phases.length, 'Replay phase count differs at '+id);
      old.phases.forEach((phase,i) => {
        const next = current.phases[i];
        requireValue(phase.type === next.type, 'Replay phase type differs at '+id);
        compare(phase.fraction,next.fraction,id+'.phase fraction');
        phase.composition.forEach((x,j) => compare(x,next.composition[j],id+'.phase composition'));
      });
    }
    for (const id of ids) {
      const before = result.value.blocks[id]?.duty_kW, after = observed.value.blocks[id]?.duty_kW;
      if (before != null || after != null) compare(before, after, id+'.duty_kW');
    }
    for (const q of energyStreams) {
      compare(result.value.energy[q.id]?.duty_kW, observed.value.energy[q.id]?.duty_kW, q.id+'.duty_kW');
    }
    console.error('Verified '+streams.length+' material streams and available selected duties against the original result.');
  }
  console.log(JSON.stringify(generated,null,2));
}
main().catch(error => { console.error(error.message); process.exitCode = 2; });
