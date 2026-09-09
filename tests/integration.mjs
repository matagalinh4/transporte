import { mkdtempSync, mkdirSync, cpSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import net from 'node:net';

const source = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const temp = mkdtempSync(join(tmpdir(), 'fleet-tests-'));
const php = process.env.PHP_BIN || 'php';
const phpArgs = process.env.PHP_EXTENSION_DIR ? ['-d', `extension_dir=${process.env.PHP_EXTENSION_DIR}`, '-d', 'extension=pdo_mysql'] : [];
const config = { db_host: process.env.TEST_DB_HOST || '127.0.0.1', db_port: Number(process.env.TEST_DB_PORT || 3306), db_user: process.env.TEST_DB_USER || 'root', db_pass: process.env.TEST_DB_PASSWORD || '', db_name: 'fleet_test_' + randomBytes(6).toString('hex'), jwt_secret: randomBytes(32).toString('hex') };
const servers = [];
let count = 0;
function fixture(action, extra = {}) {
  const r = spawnSync(php, [...phpArgs, join(temp, 'tests/fixture.php')], { input: JSON.stringify({ ...config, action, ...extra }), encoding: 'utf8' });
  if (r.error || r.status !== 0) throw new Error(r.error?.message || r.stderr || r.stdout);
  return r.stdout ? JSON.parse(r.stdout) : null;
}
const sql = (query, params = []) => fixture('sql', { sql: query, params });
async function port() {
  const server = net.createServer();
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const p = server.address().port;
  await new Promise(r => server.close(r));
  return p;
}
function check(name, actual, expected) { assert.deepEqual(actual, expected, name); count++; console.log(`OK ${count}: ${name}`); }
let urls;
async function request(path, method = 'GET', body, token, instance = 0) {
  const r = await fetch(urls[instance] + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: r.status, data: await r.json() };
}
try {
  for (const d of ['src', 'public', 'migrations', 'tests', 'cron']) cpSync(join(source, d), join(temp, d), { recursive: true });
  cpSync(join(source, 'schema.sql'), join(temp, 'schema.sql'));
  mkdirSync(join(temp, 'config'));
  writeFileSync(join(temp, 'config/config.php'), `<?php return json_decode(base64_decode('${Buffer.from(JSON.stringify(config)).toString('base64')}'), true);`);
  fixture('setup');
  urls = [];
  for (let i = 0; i < 2; i++) {
    const p = await port(); urls.push(`http://127.0.0.1:${p}`);
    const server = spawn(php, [...phpArgs, '-S', `127.0.0.1:${p}`, '-t', join(temp, 'public'), join(temp, 'public/index.php')], { stdio: 'ignore' });
    servers.push(server);
    let ready = false;
    for (let n = 0; n < 50; n++) {
      try { ready = (await request('/health', 'GET', undefined, undefined, i)).status === 200; } catch {}
      if (ready) break;
      await new Promise(r => setTimeout(r, 100));
    }
    assert.ok(ready, 'Servidor PHP iniciou');
  }
  const tokens = {};
  for (const id of ['admin', 'driver', 'other', 'reviewer']) {
    const r = await request('/auth/login', 'POST', { email: `${id}@example.test`, password: 'test-password' });
    check(`login ${id}`, r.status, 200); tokens[id] = r.data.accessToken;
  }
  check('JSON escalar rejeitado', (await request('/auth/login', 'POST', 42)).status, 400);
  check('JSON array rejeitado', (await request('/auth/login', 'POST', [])).status, 400);
  const malformed = await fetch(urls[0] + '/auth/login', {method:'POST', body:'{'});
  check('JSON malformado rejeitado', malformed.status, 400);
  check('motorista sem acesso administrativo', (await request('/vehicles', 'GET', undefined, tokens.driver)).status, 403);
  sql("UPDATE users SET status='INACTIVE' WHERE id='driver'");
  check('token de motorista desativado revogado', (await request('/trips/active', 'GET', undefined, tokens.driver)).status, 401);
  sql("UPDATE users SET status='ACTIVE' WHERE id='driver'");
  const concurrent = await Promise.all(['v1', 'v2'].map((vehicleId, i) => request('/trips/check-in', 'POST', { vehicleId }, tokens.driver, i)));
  check('dois check-ins simultâneos: somente um vence', concurrent.map(r => r.status).sort(), [201,409]);
  check('uma única viagem ativa no banco', Number(sql("SELECT COUNT(*) n FROM trips WHERE driver_id='driver' AND status='ACTIVE'")[0].n), 1);
  const trip = sql("SELECT id,vehicle_id FROM trips WHERE status='ACTIVE'")[0];
  const path = `/trips/${trip.id}/checklist`;
  const departure = { type:'DEPARTURE', fuelLevel:50, tiresOk:true, hasBodyDamage:false };
  const back = { ...departure, type:'RETURN', endOdometer:150 };
  check('retorno antes da saída rejeitado', (await request(path,'POST',back,tokens.driver)).status,409);
  check('combustível fora do intervalo rejeitado', (await request(path,'POST',{...departure,fuelLevel:101},tokens.driver)).status,422);
  check('booleano textual rejeitado', (await request(path,'POST',{...departure,tiresOk:'false'},tokens.driver)).status,422);
  check('viagem de outro motorista protegida', (await request(path,'POST',departure,tokens.other)).status,403);
  const dep = await request(path,'POST',departure,tokens.driver);
  check('checklist de saída registrado',dep.status,201);
  check('checklist duplicado rejeitado',(await request(path,'POST',departure,tokens.driver)).status,409);
  check('hodômetro regressivo rejeitado',(await request(path,'POST',{...back,endOdometer:99},tokens.driver)).status,422);
  check('approve textual rejeitado',(await request(`/checklists/${dep.data.checklistId}/validate`,'PATCH',{approve:'false'},tokens.reviewer)).status,422);
  check('reprovação do revisor',(await request(`/checklists/${dep.data.checklistId}/validate`,'PATCH',{approve:false},tokens.reviewer)).status,200);
  check('revalidação rejeitada',(await request(`/checklists/${dep.data.checklistId}/validate`,'PATCH',{approve:true},tokens.reviewer)).status,409);
  const labels = [...readFileSync(join(source,'src/Inspection.php'),'utf8').matchAll(/'([^']+)'/g)].slice(0,17).map(m=>m[1]);
  const items = Object.fromEntries(labels.map(k=>[k,'OK']));
  const release = `/vehicles/${trip.vehicle_id}/release`;
  check('inspeção parcial rejeitada',(await request(release,'PATCH',{items:{Freios:'OK'}},tokens.reviewer)).status,422);
  check('inspeção inválida rejeitada',(await request(release,'PATCH',{items:{...items,Freios:'qualquer'}},tokens.reviewer)).status,422);
  check('liberação durante viagem rejeitada',(await request(release,'PATCH',{items},tokens.reviewer)).status,409);
  check('inativação durante viagem rejeitada',(await request(`/vehicles/${trip.vehicle_id}/inactivate`,'PATCH',{},tokens.admin)).status,409);
  const returned = await request(path,'POST',back,tokens.driver);
  check('retorno preserva bloqueio de manutenção',returned.data.vehicleStatus,'MAINTENANCE');
  check('inativação não contorna manutenção',(await request(`/vehicles/${trip.vehicle_id}/inactivate`,'PATCH',{},tokens.admin)).status,409);
  check('todos os itens NOK são registrados sem estouro de reason',(await request(release,'PATCH',{items:Object.fromEntries(labels.map(k=>[k,'NOK']))},tokens.reviewer)).status,200);
  const released = await request(release,'PATCH',{items},tokens.reviewer);
  check('inspeção completa libera veículo',released.data.released,true);
  check('inspeções persistidas',Number(sql('SELECT COUNT(*) n FROM inspections')[0].n),2);
  check('ordens de manutenção encerradas',Number(sql('SELECT COUNT(*) n FROM maintenance_orders WHERE is_open=1')[0].n),0);
  sql('UPDATE vehicles SET current_odometer=10000 WHERE id=?',[trip.vehicle_id]);
  check('revisão vencida bloqueia check-in sem depender do cron',(await request('/trips/check-in','POST',{vehicleId:trip.vehicle_id},tokens.driver)).status,409);
  sql("UPDATE vehicles SET status='INACTIVE' WHERE id=?",[trip.vehicle_id]);
  check('reativação preserva revisão vencida',(await request(`/vehicles/${trip.vehicle_id}/activate`,'PATCH',{},tokens.admin)).data.status,'AWAITING_REVISION');
  check('revisão concluída libera',(await request(release,'PATCH',{items},tokens.reviewer)).data.status,'AVAILABLE');
  check('marco de revisão atualizado',Number(sql('SELECT last_revision_odometer n FROM vehicles WHERE id=?',[trip.vehicle_id])[0].n),10000);
  for(const report of ['summary','by-driver','by-vehicle','by-hour','by-day','by-week','by-month','revisions','driver-vehicle']) check(`relatório ${report}`,(await request('/reports/'+report,'GET',undefined,tokens.admin)).status,200);
  console.log(`PASS: ${count} verificações de integração`);
} finally {
  await Promise.all(servers.map(s=>new Promise(r=>{if(s.exitCode!==null)return r();s.once('exit',r);s.kill();})));
  try { fixture('drop'); } finally {
    assert.equal(dirname(resolve(temp)), resolve(tmpdir()), 'Limpeza restrita ao diretório temporário criado pelo teste');
    assert.ok(temp.startsWith(join(tmpdir(), 'fleet-tests-')));
    rmSync(temp,{recursive:true,force:true});
  }
}
