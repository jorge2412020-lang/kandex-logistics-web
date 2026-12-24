const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const {randomInt}=require('node:crypto');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
  const context=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:'no-preference',serviceWorkers:'block'});
  await context.addInitScript(()=>{
   window.arrivalTest={starts:[],ends:[],inputReady:false,duration:0};
   for(const event of ['animationstart','animationend']) document.addEventListener(event,e=>{
    if(!e.animationName.startsWith('session-'))return;
    const record=window.arrivalTest;
    record[event==='animationstart'?'starts':'ends'].push(e.animationName);
    if(event==='animationstart' && e.animationName==='session-trace'){
     const nav=document.querySelector('#catalogNav'),r=nav.getBoundingClientRect();
     const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
     record.inputReady=!document.querySelector('dialog[open]') && !nav.disabled && nav.contains(hit);
     record.duration=parseFloat(getComputedStyle(e.target,'::after').animationDuration);
    }
   });
  });
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(6500);
  const pin=String(randomInt(100000,1000000)),wrong=String((Number(pin)+1)%1000000).padStart(6,'0'),user='Operación de muestra';
  const form=page.locator('#entryCredentials form').first();
  async function submit(id,secret,setup=false){
   await form.getByLabel('Usuario',{exact:true}).fill(id);
   await form.getByLabel('PIN de 6 dígitos',{exact:true}).fill(secret);
   if(setup)await form.getByLabel('Confirmar PIN',{exact:true}).fill(secret);
   await form.getByRole('button',{name:setup?'Crear cuenta e ingresar':'Ingresar',exact:true}).click();
  }
  async function signed(){
   await page.locator('#loginPanel').waitFor({state:'hidden'});
   await page.waitForFunction(()=>document.querySelector('#grid .empty, #grid .card'));
  }
  async function verifyArrival(){
   await page.waitForFunction(()=>window.arrivalTest.ends.includes('session-trace'));
   await page.waitForFunction(()=>!document.querySelector('.shell.session-arrival'));
   const seen=await page.evaluate(()=>window.arrivalTest);
   assert.deepEqual(seen.starts.sort(),['session-catalog','session-glint','session-trace']);
   assert.deepEqual(seen.ends.sort(),seen.starts);assert(seen.inputReady,'Catálogo accesible desde el primer fotograma');
   assert.equal(seen.duration,.68);
  }
  async function leave(){
   await page.locator('#logoutNav').click();
   await form.getByRole('button',{name:'Ingresar',exact:true}).waitFor();
   assert.equal(await page.locator('#entryIntro').isVisible(),false);
  }
  await page.goto('http://127.0.0.1:4173');
  await page.getByRole('button',{name:'Omitir intro'}).click();
  assert.equal(await page.evaluate(()=>window.arrivalTest.starts.length),0);
  await submit('Administrador de muestra',pin,true);await signed();await verifyArrival();
  await page.locator('#warehouseNav').click();await page.locator('#warehouseView').waitFor();await page.locator('#catalogNav').click();
  assert.equal(await page.evaluate(()=>window.arrivalTest.starts.length),3);
  await page.locator('#accountsNav').click();await page.locator('#apAccountsTab').click();
  const accounts=page.locator('#apAccounts');await accounts.getByRole('button',{name:'Crear cuenta'}).click();
  await accounts.getByLabel('Usuario',{exact:true}).fill(user);await accounts.getByLabel('PIN inicial (6 dígitos)').fill(pin);
  await accounts.getByRole('button',{name:'Crear cuenta'}).click();await accounts.getByRole('rowheader',{name:user,exact:true}).waitFor();
  await page.locator('#apClose').click();await leave();
  await submit(user,wrong);
  await form.getByRole('alert').filter({hasText:'Revisa tu usuario'}).waitFor();
  assert.equal(await page.locator('.shell').isVisible(),false);assert.equal(await page.evaluate(()=>window.arrivalTest.starts.length),0);
  await page.setViewportSize({width:390,height:844});await submit(user,pin);await signed();await verifyArrival();
  assert.equal(await page.locator('#accountsNav').isVisible(),false);
  assert.equal(await page.locator('#add').isVisible(),false);
  await leave();await page.emulateMedia({reducedMotion:'reduce'});
  await submit(user,pin);await signed();
  assert.equal(await page.locator('.session-arrival').count(),0);assert.equal(await page.evaluate(()=>window.arrivalTest.starts.length),0);
  await page.emulateMedia({reducedMotion:'no-preference'});await page.locator('#warehouseNav').click();await page.locator('#catalogNav').click();
  assert.equal(await page.evaluate(()=>window.arrivalTest.starts.length),0);
  assert.deepEqual(errors,[]);
  console.log('Transición de 680 ms verificada en escritorio y móvil, con entradas válidas, PIN incorrecto, navegación y movimiento reducido.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
