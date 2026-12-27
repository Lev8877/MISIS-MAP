import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setupMapController } from '../src/mapController.ts';
function harness(reduced=false) {
    let seq=0, time=0; const frames=new Map();
    globalThis.requestAnimationFrame=fn=>{frames.set(++seq,fn);return seq;};
    globalThis.cancelAnimationFrame=id=>frames.delete(id);
    globalThis.window={matchMedia:()=>({matches:reduced,addEventListener(){}})};
    const handlers=new Map(); let view=[0,0,1200,480];
    const map={viewBox:{baseVal:{x:0,y:0,width:1200,height:480}},getBoundingClientRect:()=>({left:0,top:0,width:900,height:600}),setAttribute:(_,v)=>view=v.split(' ').map(Number),addEventListener:(name,fn)=>handlers.set(name,fn),setPointerCapture(){},hasPointerCapture:()=>false};
    const floorTaps=[];
    const controller=setupMapController(map,()=>{},floor=>floorTaps.push(floor));
    function emit(name,props={}){handlers.get(name)({preventDefault(){},...props});}
    function tick(count=1){while(count--&&frames.size){const callbacks=[...frames.values()];frames.clear();time+=16;for(const fn of callbacks)fn(time);}}
    return {controller,emit,tick,view:()=>view,floorTaps};
}
const near=(a,b)=>assert.ok(Math.abs(a-b)<0.05,`${a} != ${b}`);
test('Wheel zoom eases, keeps cursor anchor, then settles; new bounds snap',()=>{
    const h=harness();h.emit('wheel',{deltaY:-300,deltaMode:0,clientX:450,clientY:300});assert.deepEqual(h.view(),[0,0,1200,480]);h.tick();assert.ok(h.view()[2]<1200&&h.view()[2]>800);const partial=h.view()[2];h.tick(150);assert.ok(h.view()[2]<partial);near(h.view()[0]+h.view()[2]/2,600);near(h.view()[1]+h.view()[3]/2,240);
    for(let i=0;i<20;i++)h.emit('wheel',{deltaY:-300,deltaMode:0,clientX:450,clientY:300});h.tick(150);near(h.view()[2],240);
    h.emit('pointerdown',{pointerType:'mouse',button:0,pointerId:1,clientX:450,clientY:300});h.emit('pointermove',{pointerId:1,clientX:400,clientY:280});h.emit('pointerup',{pointerId:1,clientX:400,clientY:280});const before=h.view();h.tick(150);assert.ok(h.view()[0]>before[0]);
    h.emit('dblclick');h.tick(150);assert.deepEqual(h.view(),[0,0,1200,480]);h.controller.setBounds(800,1280);assert.deepEqual(h.view(),[0,0,800,1280]);
});
test('Reduced motion makes wheel and reset immediate',()=>{
    const h=harness(true);h.emit('wheel',{deltaY:-300,deltaMode:0,clientX:450,clientY:300});assert.ok(h.view()[2]<900);h.emit('keydown',{key:'0'});assert.deepEqual(h.view(),[0,0,1200,480]);
});

test('Transfer badge taps switch floor; drags, cancelled touches and pinches do not',()=>{
    const h=harness();
    const badge={closest:()=>({getAttribute:()=>'-1'})};
    const down={pointerType:'mouse',button:0,pointerId:1,clientX:450,clientY:300,target:badge,timeStamp:100};
    const up={pointerId:1,clientX:451,clientY:301,timeStamp:140};
    h.emit('pointerdown',down);h.emit('pointerup',up);assert.deepEqual(h.floorTaps,[-1]);
    h.emit('pointerdown',down);h.emit('pointermove',{pointerId:1,clientX:480,clientY:300});h.emit('pointerup',{...up,clientX:480});assert.deepEqual(h.floorTaps,[-1]);
    h.emit('pointerdown',{...down,pointerType:'touch'});h.emit('pointercancel',up);assert.deepEqual(h.floorTaps,[-1]);
    h.emit('pointerdown',{...down,pointerType:'touch'});h.emit('pointerdown',{...down,pointerType:'touch',pointerId:2,clientX:500});h.emit('pointerup',up);h.emit('pointerup',{...up,pointerId:2,clientX:500});assert.deepEqual(h.floorTaps,[-1]);
    h.emit('pointerdown',{...down,pointerType:'touch'});h.emit('pointerup',up);assert.deepEqual(h.floorTaps,[-1,-1]);
});
