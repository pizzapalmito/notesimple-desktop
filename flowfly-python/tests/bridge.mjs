import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {build} from 'esbuild';

const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.resolve(here, '..');
await fs.mkdir(path.join(here,'output'),{recursive:true});
const tmp = await fs.mkdtemp(path.join(here, 'output', 'integration-'));
const python = execFileSync('python',['-c','import sys;print(sys.executable)'],{encoding:'utf8'}).trim();
const windowed = path.join(path.dirname(python),'pythonw.exe');
const runtime = {python:process.platform==='win32' && await fs.access(windowed).then(()=>true,()=>false) ? windowed : python,entry:path.join(here, 'main.py')};
const bundle = path.join(tmp, 'bridge.cjs');
const packaged = process.argv[2] && path.resolve(process.argv[2], 'resources', 'MermaidEditor.exe');
const files = packaged ? JSON.parse(await fs.readFile(path.join(here,'output/package.json'),'utf8')).files : null;
await build({define:{__DRAWING_FILES__:JSON.stringify(files)},entryPoints:[path.join(root,'electron','drawing.ts')],bundle:true,platform:'node',format:'cjs',outfile:bundle});
const {editDrawing} = createRequire(import.meta.url)(bundle);
const saves=[];
const apply = async src => saves.push(src);
const fixture=await fs.readFile(path.join(here,'examples','review.drawio'));
await editDrawing(runtime,tmp,null,apply,async (_,file) => fs.writeFile(file,fixture));
assert.equal(saves.length,1);
function preview(index){
  const body=Buffer.from(saves[index].split(',')[1],'base64').toString();
  assert(body.startsWith('<!-- NoteSimple Flowfly v1 --><svg '));
  assert(body.includes(' content="'));
  return body;
}
assert(preview(0).includes('Intake'));
// Use the real launch path. Only the mouse and keyboard come from the test driver.
await editDrawing({...runtime,entry:path.join(here,'tests','editor_driver.py')},tmp,saves[0],apply);
assert(preview(1).includes('Verified'));
await editDrawing(runtime,tmp,saves[1],apply,async(_,file)=>{
  execFileSync(python,[runtime.entry,'-x',file,'-u','-o',path.join(tmp,'reopened.xml')]);
  const xml=await fs.readFile(path.join(tmp,'reopened.xml'),'utf8');
  assert(xml.includes('value="Verified"') && xml.includes('name="Notes"') && xml.includes('value="Done"'));
});
assert.equal(saves.length,2);
await assert.rejects(editDrawing(runtime,tmp,'file:///test.svg',apply),/not an editable/);
await assert.rejects(editDrawing(path.join(tmp,'missing.exe'),tmp,null,apply),/missing or has changed/);
let recovery;
await assert.rejects(editDrawing(runtime,tmp,null,async()=>{throw Error('Rejected');},async(_,file)=>{
  recovery=file;
  await fs.writeFile(file,fixture);
}),/Your drawing is available/);
assert.deepEqual(await fs.readFile(recovery),fixture);
if (packaged) {
  await editDrawing(packaged,tmp,saves[1],apply,async (_,file) => {
    const xml = path.join(tmp,'packaged.xml');
    execFileSync(packaged,['-x',file,'-u','-o',xml],{windowsHide:true,timeout:30000});
    assert.match(await fs.readFile(xml,'utf8'),/Verified/);
    await fs.writeFile(file,fixture);
  });
  assert(preview(2).includes('Intake'));
  console.log('PASS: packaged runtime inventory, reopening and saving a two-page note drawing.');
}
console.log('PASS: Python conversions, editable embedded SVG, preserved second page, repeat edit, cancel, rejected input, native hash guard and save recovery.');
