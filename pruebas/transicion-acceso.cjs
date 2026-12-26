const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {randomInt}=require('node:crypto');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
  const context=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:'no-preference',serviceWorkers:'block'});
  await context.addInitScript(()=>{
   window.approvals=[];
   new MutationObserver(records=>{
    for(const {target} of records){
     if(target.id!=='sessionApproval')continue;
     const shell=document.querySelector('.shell'),login=document.querySelector('#loginPanel');
     if(!target.hidden){
      const box=target.getBoundingClientRect();
      window.approvals.push({
       start:performance.now(),text:target.innerText.trim(),focus:document.activeElement.id,
       separate:getComputedStyle(shell).display==='none'&&login.hidden&&!document.documentElement.classList.contains('signed-in'),
       full:box.x===0&&box.y===0&&Math.abs(box.width-innerWidth)<=1&&Math.abs(box.height-innerHeight)<=1,
       hit:target.contains(document.elementFromPoint(innerWidth/2,innerHeight/2)),
       animations:target.getAnimations({subtree:true}).length
      });
     }else{
      const last=window.approvals.at(-1);
      if(last){last.duration=performance.now()-last.start;last.nextFocus=document.activeElement.id;}
     }
    }
   }).observe(document,{subtree:true,attributes:true,attributeFilter:['hidden']});
  });
  const url='http://127.0.0.1:4173',errors=[];
  async function open(width,height){
   const p=await context.newPage();
   p.setDefaultTimeout(7500);p.on('pageerror',e=>errors.push(e.message));
   await p.setViewportSize({width,height});await p.goto(url);await p.getByRole('button',{name:'Omitir intro'}).click();return p;
  }
  const admin='Administrador de muestra',employee='Usuario de muestra';
  const pin=String(randomInt(100000,1000000)),otherPin=String((Number(pin)+1)%1000000).padStart(6,'0');
  const form=p=>p.locator('#entryCredentials form').first();
  async function submit(p,name,secret,repeat){
   const f=form(p);await f.getByLabel('Usuario',{exact:true}).fill(name);
   await f.getByLabel('PIN de 6 dígitos',{exact:true}).fill(secret);
   if(repeat!==undefined)await f.getByLabel('Confirmar PIN',{exact:true}).fill(repeat);
   await f.getByRole('button',{name:repeat===undefined?'Ingresar':'Crear cuenta e ingresar',exact:true}).click();
  }
  async function verifyApproval(p,reduced=false,capture=''){
   await p.locator('#sessionApproval').waitFor();
   if(capture){
    await p.waitForFunction(()=>window.approvals[0]&&performance.now()-window.approvals[0].start>=230);
    await p.screenshot({path:'capturas-transicion/'+capture+'.png'});
   }
   await p.waitForFunction(()=>window.approvals.at(-1)?.duration);
   const seen=await p.evaluate(()=>window.approvals);
   assert.equal(seen.length,1);
   const state=seen[0];
   assert.equal(state.text,'USUARIO AUTORIZADO');assert(state.separate&&state.full&&state.hit);
   assert.equal(state.focus,'sessionApprovalTitle');assert.equal(state.nextFocus,'catalogTitle');
   assert(state.duration>=760&&state.duration<1450,'Duración observada '+Math.round(state.duration)+' ms');
   assert.equal(state.animations>0,!reduced);
   assert(await p.locator('#catalogTitle').isVisible());
   console.log('Confirmación a '+p.viewportSize().width+' px durante '+Math.round(state.duration)+' ms, movimiento reducido '+reduced+'.');
  }
  async function leave(p){
   await p.locator('#logoutNav').click();await form(p).getByRole('button',{name:'Ingresar',exact:true}).waitFor();
   assert(await p.locator('#sessionApproval').isHidden());assert(await p.locator('#entryIntro').isHidden());
  }
  await fs.mkdir('capturas-transicion',{recursive:true});
  const a=await open(1440,900);
  assert(await a.locator('#sessionApproval').isHidden());
  await submit(a,admin,pin,otherPin);await form(a).getByRole('alert').filter({hasText:'deben coincidir'}).waitFor();
  assert.equal(await a.evaluate(()=>window.approvals.length),0);
  // A previous database connection keeps initialization pending until after the visual confirmation.
  await a.evaluate(()=>new Promise((resolve,reject)=>{
   const req=indexedDB.open('kandex-web',1);req.onerror=()=>reject(req.error);
   req.onsuccess=()=>{window.previousDatabase=req.result;resolve();};
  }));
  await submit(a,admin,pin,pin);await verifyApproval(a,false,'escritorio');
  assert.equal(await a.locator('#grid .card, #grid .empty').count(),0);
  await a.evaluate(()=>window.previousDatabase.close());
  await a.waitForFunction(()=>document.querySelector('#grid .empty,#grid .card'));
  await a.locator('#accountsNav').click();await a.locator('#apAccountsTab').click();
  const accounts=a.locator('#apAccounts');
  await accounts.getByRole('button',{name:'Crear cuenta',exact:true}).click();
  await accounts.getByLabel('Usuario',{exact:true}).fill(employee);await accounts.getByLabel('PIN inicial (6 dígitos)').fill(pin);
  await accounts.getByRole('button',{name:'Crear cuenta'}).click();await accounts.getByRole('rowheader',{name:employee,exact:true}).waitFor();
  const e=await open(390,844);
  await submit(e,employee,otherPin);await form(e).getByRole('alert').filter({hasText:'Revisa tu usuario'}).waitFor();
  assert.equal(await e.evaluate(()=>window.approvals.length),0);assert(await e.locator('.shell').isHidden());
  await submit(e,employee,pin);await verifyApproval(e,false,'movil');assert(await e.locator('#accountsNav').isHidden());
  await e.locator('#warehouseNav').click();await e.locator('#catalogNav').click();assert.equal(await e.evaluate(()=>window.approvals.length),1);
  await leave(e);await e.emulateMedia({reducedMotion:'reduce'});await submit(e,employee,pin);await verifyApproval(e,true);await leave(e);
  // Save an account restriction from the administrator window while the confirmation is onscreen.
  await accounts.getByRole('button',{name:'Administrar a '+employee}).click();
  await accounts.getByLabel('Cuenta habilitada').uncheck();
  // Signal the open screen directly between the two test tabs so switching tabs cannot delay the save.
  await accounts.getByRole('button',{name:'Guardar permisos'}).evaluate(save=>{
   const channel=new BroadcastChannel('prueba-confirmacion-abierta');
   channel.onmessage=()=>{channel.close();save.click();};
  });
  await e.evaluate(()=>{
   new MutationObserver(()=>{
    if(document.documentElement.classList.contains('signed-in'))sessionStorage.setItem('test-catalog-visible','yes');
   }).observe(document.documentElement,{attributes:true,attributeFilter:['class']});
   const screen=document.querySelector('#sessionApproval'),channel=new BroadcastChannel('prueba-confirmacion-abierta');
   const observer=new MutationObserver(()=>{
    if(screen.hidden)return;
    observer.disconnect();channel.postMessage('abierta');channel.close();
   });
   observer.observe(screen,{attributes:true,attributeFilter:['hidden']});
  });
  await submit(e,employee,pin);
  await a.getByText('Permisos de la cuenta guardados.',{exact:true}).waitFor();
  await form(e).getByRole('button',{name:'Ingresar',exact:true}).waitFor();
  assert.equal(await e.evaluate(()=>sessionStorage.getItem('test-catalog-visible')),null);
  await submit(e,employee,pin);await form(e).getByRole('alert').filter({hasText:'Revisa tu usuario'}).waitFor();
  assert.equal(await e.evaluate(()=>window.approvals.length),0);assert(await e.locator('.shell').isHidden());
  assert.deepEqual(errors,[]);
  console.log('Pantalla independiente, foco, catálogo lento, rechazo de acceso, navegación y revocación comprobados.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
