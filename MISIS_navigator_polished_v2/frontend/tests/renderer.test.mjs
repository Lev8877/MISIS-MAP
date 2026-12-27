import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setupRouteRenderer } from '../src/routeRenderer.ts';
const setup = (reduce = false) => {
    let animationCalls = 0;
    const selected=[];
    class Element {
        constructor(tag) { this.tag = tag; this.children = []; this.attributes = {}; this.listeners = {}; this.classList = { add:()=>{} }; }
        setAttribute(k,v) { this.attributes[k] = v; }
        addEventListener(name,fn) { this.listeners[name]=fn; }
        append(...elements) { this.children.push(...elements); }
        appendChild(el) { this.append(el); }
        replaceChildren() { this.children=[]; }
        cloneNode() { const clone = new Element(this.tag); clone.attributes = {...this.attributes}; return clone; }
        getTotalLength() { return 100; }
        animate() { animationCalls++; return { cancel(){} }; }
    }
    globalThis.document = {createElementNS:(_,tag)=>new Element(tag)};
    globalThis.window = {matchMedia:()=>({matches:reduce,addEventListener(){}})};
    globalThis.ResizeObserver = class { observe(){} };
    const route = new Element('g'), markers = new Element('g');
    markers.ownerSVGElement={getBoundingClientRect:()=>({width:700,height:900})};
    const renderer=setupRouteRenderer(route,markers,floor=>selected.push(floor));
    const labels=()=>markers.children.flatMap(n=>n.children).filter(n=>n.tag==='text').map(n=>n.textContent);
    return {renderer,route,markers,labels,selected,animationCalls:()=>animationCalls};
};
test('Labels show actual exit floor and animate a line only once on each floor',()=>{
    const h=setup();
    const points=[{x:10,y:15,z:1},{x:20,y:25,z:1},{x:30,y:40,z:2},{x:30,y:40,z:3},{x:90,y:100,z:3}];
    const transfers=[{start:1,end:3,kind:'elevator',floors:[1,2,3]}];
    h.renderer.draw(points,1,transfers,900,1280);assert.deepEqual(h.labels(),['↑ 3 эт.']);assert.equal(h.animationCalls(),2);assert.equal(h.route.children.length,2);
    h.renderer.draw(points,2,transfers,800,1280);assert.deepEqual(h.labels(),['↑ 3 эт.']);assert.equal(h.route.children.length,0);
    h.renderer.draw(points,3,transfers,1200,480);assert.deepEqual(h.labels(),['3 эт.']);assert.equal(h.animationCalls(),4);
    h.renderer.draw(points,1,transfers,900,1280);assert.equal(h.animationCalls(),4);
    const descending=[...points].reverse();h.renderer.draw(descending,3,[{start:1,end:3,kind:'elevator',floors:[3,2,1]}],1200,480);assert.deepEqual(h.labels(),['↓ 1 эт.']);assert.equal(h.animationCalls(),6);
    h.renderer.draw([],3,[],1200,480);assert.equal(h.route.children.length,0);assert.equal(h.markers.children.length,0);
});
test('Reduced motion renders route without calling animate',()=>{
    const h=setup(true);h.renderer.draw([{x:1,y:1,z:1},{x:10,y:10,z:1}],1,[],900,1280);assert.equal(h.animationCalls(),0);assert.equal(h.route.children.length,2);
});

test('Compact departure badges target the final floor; arrival is not an active link',()=>{
    const h=setup();
    const points=[{x:100,y:100,z:1},{x:200,y:200,z:2},{x:200,y:200,z:10}];
    const transfers=[{start:0,end:2,kind:'elevator',floors:[1,2,10]}];
    h.renderer.draw(points,1,transfers,900,1280);
    const badge=h.markers.children.find(e=>e.tag==='g');
    assert.equal(badge.attributes['data-transfer-floor'],'10');assert.equal(badge.attributes.role,'button');assert.equal(badge.attributes.tabindex,'0');
    const scale=Number(badge.attributes.transform.match(/scale\(([^)]+)\)/)[1]);
    const fit=Math.min(700/900,900/1280);const oldScale=Math.max(1,Math.min(3.2,13/(23*fit)));assert.ok(scale/oldScale<.7);
    badge.listeners.keydown({key:'Enter',preventDefault(){},stopPropagation(){}});assert.deepEqual(h.selected,[10]);
    badge.listeners.click({detail:1});assert.deepEqual(h.selected,[10]);
    badge.listeners.click({detail:0});assert.deepEqual(h.selected,[10,10]);
    h.renderer.draw(points,10,transfers,1200,480);
    const arrival=h.markers.children.find(e=>e.tag==='g');assert.equal(arrival.attributes['data-transfer-floor'],undefined);
});
