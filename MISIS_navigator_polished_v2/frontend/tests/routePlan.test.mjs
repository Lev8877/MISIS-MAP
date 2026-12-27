import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getTransfers, makeSteps } from '../src/routePlan.ts';
const data = JSON.parse(readFileSync(new URL('../../backend/backend/data.json', import.meta.url)));
const nodes = new Map(data.nodes.map(node => [node.code, node]));
const types = new Map(data.room_types.map(type => [type.name, type.category]));
const rooms = new Map(data.rooms.map(room => [`${room.floor}:${room.number}`, room]));
const position = node => ({ x: node.x, y: node.y, z: node.floor });
const locations = data.nodes.filter(n => n.room).map(n => { const r = rooms.get(`${n.floor}:${n.room}`); return { id:n.code, name:r.name, type:types.get(r.type), position:position(n) }; });
const edges = new Map(data.edges.flatMap(e => [[`${e.from}:${e.to}`, e],[`${e.to}:${e.from}`, e]]));
function routesFrom(from, mode) {
    const adjacency = new Map(data.nodes.map(n => [n.code, []]));
    for (const e of data.edges) {
        if (mode !== 'auto' && nodes.get(e.from).floor !== nodes.get(e.to).floor && e.type !== mode) continue;
        adjacency.get(e.from).push([e.to, e.length]); adjacency.get(e.to).push([e.from,e.length]);
    }
    const distances = new Map([[from,0]]), previous = new Map(), queue = [[from,0]];
    while (queue.length) {
        queue.sort((a,b)=>b[1]-a[1]); const [n,d] = queue.pop();
        if (distances.get(n) !== d) continue;
        for (const [next, length] of adjacency.get(n)) {
            if (d + length >= (distances.get(next) ?? Infinity)) continue;
            distances.set(next,d+length); previous.set(next,n); queue.push([next,d+length]);
        }
    }
    return to => { const path = [to]; while (path.at(-1)!==from) { const prev=previous.get(path.at(-1)); assert.ok(prev,`Unreachable ${to}`); path.push(prev); } return path.reverse(); };
}
function plan(from,to,mode) {
    const path = routesFrom(from,mode)(to), points=path.map(id=>position(nodes.get(id)));
    const transfers = getTransfers(points,locations,mode);
    return {path,points,transfers,steps:makeSteps(points,transfers,locations.find(l=>l.id===to).name)};
}
test('Multi-floor instructions use the true exit floor and method',()=>{
    const p=plan('b1-hall1','b1000','elevator'); assert.equal(p.transfers.length,1); assert.equal(p.transfers[0].kind,'elevator'); assert.equal(p.transfers[0].floors.at(-1),10); assert.equal(p.steps.length,3); assert.match(p.steps[1].text,/Поднимитесь на лифте на 10-й этаж/);
    const reverse=plan('b1000','b1-hall1','stairs'); assert.equal(reverse.transfers.length,2); assert.match(reverse.steps.filter(s=>s.kind==='transfer')[0].text,/Спуститесь по лестнице на 2-й этаж/); assert.match(reverse.steps.filter(s=>s.kind==='transfer')[1].text,/Спуститесь по лестнице на 1-й этаж/);
    const basement=plan('b1000','cloakroom-1','elevator'); assert.match(basement.steps.find(s=>s.kind==='transfer').text,/−1-й этаж/);
});
test('Same-floor walk and a transfer with a horizontal connection',()=>{
    const same=plan('b1-hall1','b1-hall2','auto'); assert.equal(same.transfers.length,0); assert.equal(same.steps.length,1);
    const points=[{x:1,y:1,z:1},{x:1,y:1,z:2},{x:8,y:8,z:2},{x:8,y:8,z:3}];
    const run=getTransfers(points,[], 'auto'); assert.equal(run.length,2); assert.equal(run[0].kind,'unknown'); assert.equal(makeSteps(points,run).length,4);
});
test('Seed graph: every vertical edge is represented with the correct method',()=>{
    const sources=['entrance-b','cloakroom-1','b1-hall1','stairs1-main','elevator2-west-1','stairs3-west','b1000','b1120'];
    let checked=0;
    for (const mode of ['auto','stairs','elevator']) for (const from of sources) {
        const route=routesFrom(from,mode);
        for (const destination of locations) {
            const path=route(destination.id), points=path.map(id=>position(nodes.get(id)));
            const transfers=getTransfers(points,locations,mode), steps=makeSteps(points,transfers,destination.name);
            for (let i=0;i<points.length-1;i++) {
                const matching=transfers.filter(t=>t.start<=i&&i<t.end);
                if (points[i].z===points[i+1].z) assert.equal(matching.length,0);
                else { assert.equal(matching.length,1); assert.equal(matching[0].kind,edges.get(`${path[i]}:${path[i+1]}`).type); }
            }
            assert.equal(steps.filter(s=>s.kind==='transfer').length,transfers.length);
            assert.equal(steps.at(-1).floor,destination.position.z);
            checked++;
        }
    }
    console.log(`Checked ${checked} routes against the packaged graph`);
});
