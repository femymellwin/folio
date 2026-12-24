import { test } from "node:test";
import assert from "node:assert/strict";
import { COLOR_COLLECTIONS,DEFAULT_APPEARANCE,GRADIENTS,TEXTURES,parseAppearance } from "./appearance.ts";
import { ribbonBands,treemapTiles,validSegments } from "./chart-layout.ts";

test("appearance preferences validate every choice and discard malformed stored values",()=>{
  assert.equal(Object.keys(COLOR_COLLECTIONS).length,16);assert.equal(TEXTURES.filter(value=>value!=="none").length,12);
  for(const raw of [null,"broken","null","[]",JSON.stringify({collection:"__proto__",texture:"url(evil)",distribution:"constructor"})])assert.deepEqual(parseAppearance(raw),DEFAULT_APPEARANCE);
  assert.deepEqual(parseAppearance(JSON.stringify({collection:"ocean",texture:"waves",distribution:"crystal"})),{...DEFAULT_APPEARANCE,collection:"ocean",texture:"waves",distribution:"crystal"});
  assert.deepEqual(parseAppearance(JSON.stringify({collection:"forest",texture:"unknown"})),{...DEFAULT_APPEARANCE,collection:"forest"});
});
test("all accent inks retain text contrast on white",()=>{
  const luminance=(hex:string)=>{const channels=hex.slice(1).match(/../g)!.map(value=>parseInt(value,16)/255).map(value=>value<=.04045?value/12.92:((value+.055)/1.055)**2.4);return channels[0]*.2126+channels[1]*.7152+channels[2]*.0722;};
  for(const collection of Object.values(COLOR_COLLECTIONS))assert.ok(1.05/(luminance(collection.ink)+.05)>=4.5,collection.name);
});
test("the uploaded gradients and intensity validate while old appearance settings keep working",()=>{
  assert.equal(Object.keys(GRADIENTS).filter(key=>key!=="none").length,12);
  assert.deepEqual(parseAppearance(JSON.stringify({collection:"spring",gradient:"royal",intensity:200})),{...DEFAULT_APPEARANCE,collection:"spring",gradient:"royal",intensity:100});
  assert.equal(parseAppearance(JSON.stringify({intensity:-10})).intensity,0);
  assert.equal(parseAppearance(JSON.stringify({gradient:"url(evil)",intensity:"100"})).gradient,"none");
});
const segments=[40,28,19,13].map((value,index)=>({name:String(index),value,color:"#7662cb"}));
test("treemap tiles preserve exact shares, cover the canvas and never overlap",()=>{
  for(const input of [segments,[segments[0]],[...segments,{name:"tiny",value:.001,color:"red"}]]){
    const total=input.reduce((sum,row)=>sum+row.value,0),tiles=treemapTiles(input);
    assert.ok(Math.abs(tiles.reduce((sum,tile)=>sum+tile.width*tile.height,0)-320*180)<1e-7);
    for(const tile of tiles){assert.ok(tile.x>=0&&tile.y>=0&&tile.x+tile.width<=320+1e-8&&tile.y+tile.height<=180+1e-8);assert.ok(Math.abs(tile.width*tile.height/(320*180)-tile.value/total)<1e-10);}
    for(let i=0;i<tiles.length;i++)for(let j=i+1;j<tiles.length;j++){const a=tiles[i],b=tiles[j];assert.ok(Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x)<=1e-8||Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y)<=1e-8);}
  }
  assert.deepEqual(treemapTiles([]),[]);assert.deepEqual(treemapTiles(segments,0,180),[]);
});
test("prism ribbon chevrons preserve each category's area and total width",()=>{
  const bands=ribbonBands(segments);assert.ok(Math.abs(bands.reduce((sum,band)=>sum+band.width,0)-320)<1e-8);
  for(const band of bands){const area=Math.abs(band.points.reduce((sum,[x,y],index)=>{const [nx,ny]=band.points[(index+1)%band.points.length];return sum+x*ny-nx*y;},0))/2;assert.ok(Math.abs(area/(320*51)-band.value/100)<1e-10);}
});
test("zero, negative and non-finite measurements cannot generate invalid chart geometry",()=>{
  const invalid=[0,-1,NaN,Infinity].map((value,index)=>({name:String(index),value,color:"grey"}));
  assert.deepEqual(validSegments(invalid),[]);assert.deepEqual(treemapTiles(invalid),[]);assert.deepEqual(ribbonBands(invalid),[]);assert.deepEqual(treemapTiles(segments,Infinity,180),[]);
});
