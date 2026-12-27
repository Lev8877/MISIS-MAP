import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {searchLocations,resolveLocation,optionName} from "../web/search.js";

const data=JSON.parse(readFileSync(new URL("../data.json",import.meta.url),"utf8"));
const rooms=new Map(data.rooms.map(room=>[room.number,room]));
const types=new Map(data.room_types.map(type=>[type.name,type.category]));
const locations=data.nodes.filter(node=>node.room!==null).map(node=>({id:node.code,
  name:rooms.get(node.room).name,type:types.get(rooms.get(node.room).type),position:{x:node.x,y:node.y,z:node.floor}}));
const ids=query=>searchLocations(locations,query).map(item=>item.id);

test("floor words can be in either order",()=>{
  assert.deepEqual(ids("этаж 2"),ids("2 этаж"));
  assert.deepEqual(ids("этаж2"),ids("2этаж"));
  assert.equal(ids("этаж 2").length,29);
  assert.ok(searchLocations(locations,"на 2 этаже").every(item=>item.position.z===2));
  assert.equal(resolveLocation(locations,"этаж 2"),null);
});
test("name and floor tokens are independent of word order",()=>{
  for(const query of ["библиотека этаж 1","1 этаж библиотека","этаж 1 библиотека","в библиотеке на 1 этаже"])
    assert.equal(resolveLocation(locations,query)?.id,"library1");
  assert.deepEqual(ids("главный б вход"),["entrance-b"]);
  assert.equal(resolveLocation(locations,"гардероб -1")?.id,"cloakroom-1");
  assert.equal(resolveLocation(locations,"-1 этаж гардероб")?.id,"cloakroom-1");
});
test("room numbers and Latin/Cyrillic suffixes match",()=>{
  for(const query of ["301","Б-301","B301","аудитория 301","3 этаж кабинет 301"])
    assert.equal(resolveLocation(locations,query)?.id,"b301");
  for(const query of ["335a","Б335а","B-335a"])
    assert.equal(resolveLocation(locations,query)?.id,"b335a");
  assert.equal(resolveLocation(locations,"1036")?.id,"b1036");
});
test("partial words still suggest candidates and wrong floors return none",()=>{
  assert.ok(ids("библ 1 этаж").includes("library1"));
  assert.equal(ids("библиотека 2 этаж").length,0);
  assert.equal(resolveLocation(locations,"неизвестное место"),null);
});
test("ambiguous query never selects an arbitrary first location",()=>{
  assert.equal(resolveLocation(locations,"235"),null);
  assert.equal(resolveLocation(locations,"лифт"),null);
  assert.equal(resolveLocation(locations,""),null);
  const selected=locations.find(item=>item.id==="b235-south");
  assert.equal(resolveLocation(locations,optionName(selected),selected.id)?.id,selected.id);
});
