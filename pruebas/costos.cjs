const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const {randomInt} = require('node:crypto');

(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try {
  const context=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:'reduce',serviceWorkers:'block',acceptDownloads:true});
  const page=await context.newPage();
  const errors=[];
  function watch(p){p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());p.setDefaultTimeout(13000);}
  watch(page);
  const base='http://127.0.0.1:4173';
  const admin='Administrador demo',viewer='Consulta demo',supervisor='Supervisor demo';
  const pins=new Map([admin,viewer,supervisor].map(u=>[u,String(randomInt(100000,1000000))]));
  async function login(p,user,first=false){
   const f=p.locator('#entryCredentials form').first();
   await f.getByLabel('Usuario',{exact:true}).fill(user);
   await f.getByLabel('PIN de 6 dígitos',{exact:true}).fill(pins.get(user));
   if(first)await f.getByLabel('Confirmar PIN',{exact:true}).fill(pins.get(user));
   await f.getByRole('button',{name:first?'Crear cuenta e ingresar':'Ingresar',exact:true}).click();
   await p.locator('#loginPanel').waitFor({state:'hidden'});
   await p.waitForFunction(()=>Boolean(document.querySelector('#grid .card, #grid .empty')));
  }
  async function selectPart(p,part){
   await p.locator('#catalogNav').click();
   await p.locator('#grid .card').filter({has:p.locator('.part',{hasText:part})}).getByRole('button',{name:'Ver ficha'}).click();
   await p.locator('#detail .detail-part').filter({hasText:part}).waitFor();
  }
  async function editor(p,part){
   await selectPart(p,part);
   await p.locator('#detail').getByRole('button',{name:'Editar',exact:true}).click();
   await p.locator('#editor').waitFor();
   return p.locator('#materialCost');
  }
  async function save(p){
   await p.locator('#saveMaterial').click();
   try {await p.locator('#editor').waitFor({state:'hidden',timeout:5000});}
   catch {throw Error('No se guardó la ficha: '+await p.locator('#formError').innerText());}
  }
  async function detail(p,part){
   await selectPart(p,part); const panel=p.locator('#detail .cost-detail');
   await panel.locator('summary').first().click();await panel.locator('.cost-body p').waitFor();return panel;
  }
  async function calculator(host,qty,expected){
   const calc=host.locator('.cost-calculator');await calc.locator('summary').click();
   await calc.getByLabel('Cantidad de piezas').fill(qty);
   assert((await calc.locator('output').innerText()).includes(expected));
   await calc.locator('summary').click();
   await calc.locator('summary').click();
   assert.equal(await calc.getByLabel('Cantidad de piezas').inputValue(),'');
   assert.equal(await calc.locator('output').innerText(),'');
   await calc.locator('summary').click();
  }
  async function addUser(user,role,cost){
   await page.locator('#accountsNav').click();
   const add=page.locator('#infoContent details').filter({has:page.getByText('Agregar usuario',{exact:true})});
   await add.locator('summary').click();const f=add.locator('form');
   await f.getByLabel('Usuario',{exact:true}).fill(user);
   await f.getByLabel('PIN inicial (6 dígitos)').fill(pins.get(user));
   await f.getByRole('combobox',{name:/^Rol/}).selectOption(role);
   await f.getByLabel('Acceso a costos de prueba').selectOption(cost);
   await f.getByRole('button',{name:'Crear cuenta',exact:true}).click();
   await page.locator('#infoContent tr').filter({hasText:user}).waitFor();
   await page.locator('#closeInfo').click();
  }
  async function changeGrant(user,grant){
   await page.locator('#accountsNav').click();
   await page.locator('#infoContent tr').filter({hasText:user}).getByRole('button',{name:'Administrar'}).click();
   await page.getByLabel('Acceso a costos de prueba').selectOption(grant);
   await page.getByRole('button',{name:'Guardar permisos'}).click();
   await page.locator('#infoContent tr').filter({hasText:user}).waitFor();
   await page.locator('#closeInfo').click();
  }
  await page.goto(base);await login(page,admin,true);
  await page.getByRole('button',{name:'Cargar ejemplos ficticios'}).click();
  await page.waitForFunction(()=>document.querySelectorAll('#grid .card').length===6);

  const unit=page.locator('#unitCost'),currency=page.locator('#costCurrency');
  const form=await editor(page,'DEMO-001');
  assert.equal(await unit.inputValue(),'');assert.equal(await currency.inputValue(),'USD');
  await currency.selectOption('EUR');await form.getByRole('button',{name:'Usar como predeterminada'}).click();
  assert.match(await form.getByRole('status').first().innerText(),/EUR/);
  await unit.fill('0,0375');await calculator(form,'1200','45.00 EUR');
  await save(page);
  const panel=await detail(page,'DEMO-001');
  assert.match(await panel.locator('.cost-amount').innerText(),/0\.0375 EUR/);
  await calculator(panel,'400','15.00 EUR');
  console.log('Ficha anterior, valor fraccionario y calculadora temporal correctos.');

  await page.locator('#add').click();await page.locator('#editor').waitFor();
  assert.equal(await currency.inputValue(),'EUR');assert.equal(await unit.inputValue(),'');
  const f=page.locator('#materialForm');
  await f.locator('[name=part]').fill('PROBE-7');await f.locator('[name=name]').fill('Terminal de prueba');
  await page.locator('#categoryChoice').selectOption('manual');
  await f.locator('[name=category]').fill('Terminales');await f.locator('[name=unit]').fill('Pieza');
  await f.locator('[name=features]').fill('Pieza ficticia de prueba');
  const photo64=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=40;c.height=30;c.getContext('2d').fillRect(6,6,20,10);return c.toDataURL('image/png').split(',')[1];});
  await page.locator('#photoInput').setInputFiles({name:'demo.png',mimeType:'image/png',buffer:Buffer.from(photo64,'base64')});
  await page.locator('#photoRows img').waitFor();
  await currency.selectOption('USD');await unit.fill('0.125');await save(page);
  assert.match(await (await detail(page,'PROBE-7')).locator('.cost-amount').innerText(),/0\.125 USD/);
  await editor(page,'DEMO-001');assert.equal(await currency.inputValue(),'EUR');assert.equal(await unit.inputValue(),'0.0375');
  await unit.fill('0.037');await page.locator('#cancelEditor').click();
  assert.match(await (await detail(page,'DEMO-001')).locator('.cost-amount').innerText(),/0\.0375 EUR/);
  console.log('Alta con moneda diferente y cancelación sin cambios correctas.');

  // Prueba de salida por los mismos controles que usa el operador.
  await page.evaluate(()=>{window.print=()=>{document.documentElement.dataset.lastPrint=document.querySelector('#printSheet').textContent;};});
  await page.locator('#detail').getByRole('button',{name:'Imprimir ficha'}).click();
  await page.getByRole('button',{name:'Imprimir / Guardar PDF'}).click();
  await page.waitForFunction(()=>document.documentElement.dataset.lastPrint?.includes('DEMO-001'));
  assert.doesNotMatch(await page.locator('.sheet-preview').innerText(),/0\.0375|EUR|Costo de prueba/);
  await page.locator('#closeInfo').click();
  assert.doesNotMatch(await page.locator('#printSheet').textContent(),/0\.0375|EUR|Calculadora|USD|Costo de prueba/);
  await page.locator('#printListMode').click();await page.locator('#printMatches').click();
  assert.deepEqual(await page.locator('#printSheet th').allTextContents(),['Número de parte','Locación','Comentario']);
  assert.doesNotMatch(await page.locator('#printSheet').textContent(),/0\.0375|EUR|Costo/);
  await page.locator('#backupsNav').click();
  const download=page.waitForEvent('download');
  await page.getByRole('button',{name:'Descargar respaldo'}).click();
  const buffer=await fs.readFile(await (await download).path()),length=Number(buffer.subarray(8,20).toString());
  const metadata=buffer.subarray(20,20+length).toString(); assert(metadata.includes('PROBE-7'));
  assert.doesNotMatch(metadata,/"(?:0\.0375|0\.125|EUR|USD|1200|45\.00)"|demo-unit-cost/);
  await page.locator('#closeInfo').click();
  console.log('Ficha impresa, lista y respaldo verificados sin importes.');

  await addUser(viewer,'employee','view');await addUser(supervisor,'supervisor','none');
  const second=await context.newPage();watch(second);await second.goto(base);await login(second,viewer);
  const view=await detail(second,'DEMO-001');await calculator(view,'80','3.00 EUR');
  assert.equal(await second.locator('#detail').getByRole('button',{name:'Editar',exact:true}).count(),0);
  await changeGrant(viewer,'none');await second.getByRole('heading',{name:'Iniciar sesión',exact:true}).waitFor();
  await login(second,viewer);await selectPart(second,'DEMO-001');
  assert.equal(await second.locator('#detail .cost-detail').count(),0);
  await second.locator('#logoutNav').click();await login(second,supervisor);
  await editor(second,'DEMO-001');assert.equal(await second.locator('#materialCost').isVisible(),false);
  await second.locator('#materialForm [name=notes]').fill('Nota pública de prueba');await save(second);
  assert.match(await (await detail(page,'DEMO-001')).locator('.cost-amount').innerText(),/0\.0375 EUR/);
  await changeGrant(supervisor,'view');await second.getByRole('heading',{name:'Iniciar sesión',exact:true}).waitFor();await login(second,supervisor);
  await editor(second,'DEMO-001');assert.equal(await second.locator('#unitCost').count(),0);
  assert.match(await second.locator('#materialCost .cost-amount').innerText(),/0\.0375 EUR/);
  await second.locator('#cancelEditor').click();
  await changeGrant(supervisor,'edit');await second.getByRole('heading',{name:'Iniciar sesión',exact:true}).waitFor();await login(second,supervisor);
  await editor(second,'PROBE-7');await second.locator('#unitCost').fill('0');await save(second);
  assert.match(await (await detail(second,'PROBE-7')).locator('.cost-amount').innerText(),/0\.00 USD/);
  await editor(second,'PROBE-7');await second.locator('#unitCost').fill('');await save(second);
  assert.match(await (await detail(second,'PROBE-7')).locator('.cost-body').innerText(),/sin registrar/);
  console.log('Consulta, edición, revocación entre pestañas, costo cero y campo opcional correctos.');
  await second.close();

  // El respaldo general conserva los costos locales de las mismas fichas, nunca los importa.
  await page.locator('#backupsNav').click();
  await page.locator('#restoreInput').setInputFiles({name:'prueba.kandex',mimeType:'application/octet-stream',buffer});
  await page.locator('#infoDialog').waitFor({state:'hidden'});
  assert.match(await (await detail(page,'DEMO-001')).locator('.cost-amount').innerText(),/0\.0375 EUR/);
  await page.locator('#detail').getByRole('button',{name:'Mover a papelera'}).click();
  await page.locator('#detail .detail-part').waitFor({state:'hidden'});
  await page.locator('#trashNav').click();
  await page.getByRole('button',{name:'Eliminar definitivamente DEMO-001'}).click();
  await page.getByText('La papelera está vacía.').waitFor();
  assert.equal(await page.evaluate(async()=>{const req=db.transaction('settings').objectStore('settings').getAll();return await new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result.filter(v=>v.id.startsWith('demo-unit-cost:')).length);req.onerror=()=>reject(req.error);});}),0);
  assert.deepEqual(errors,[]);
  console.log('Restauración y borrado definitivo verificados.');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
