const { chromium } = require('playwright-core');
const { mkdir } = require('node:fs/promises');
const { randomInt } = require('node:crypto');

(async () => {
  await mkdir('screens', { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({viewport:{width:1600,height:1080},deviceScaleFactor:1.5,reducedMotion:'reduce',serviceWorkers:'block'});
    page.setDefaultTimeout(20000);
    await page.goto('http://127.0.0.1:4173', {waitUntil:'load'});
    const credentials = page.locator('#entryCredentials form').first();
    const pin = String(randomInt(100000,1000000));
    await credentials.getByLabel('Usuario',{exact:true}).fill('Demostración');
    await credentials.getByLabel('PIN de 6 dígitos',{exact:true}).fill(pin);
    await credentials.getByLabel('Confirmar PIN',{exact:true}).fill(pin);
    await credentials.getByRole('button',{name:'Crear cuenta e ingresar'}).click();
    await page.getByRole('button',{name:'Cargar ejemplos ficticios'}).click();
    await page.waitForFunction(() => document.querySelectorAll('#grid .card').length === 6);
    await page.evaluate(async () => {
      for (const [part,file] of [['DEMO-001','conector'],['DEMO-002','terminal']]) {
        const response = await fetch('/capturas/'+file+'.webp');
        if (!response.ok) throw Error('No se encontró la fotografía de demostración.');
        const photo = await optimize(await response.blob());
        photo.id = materials.find(d => d.part === part).photoIds[0];
        await transaction(['photos'],'readwrite', tx => tx.objectStore('photos').put(photo));
      }
      const racks = ['A01','A02','A03','B01','B02','B03'].map((name,i) => ({
        id:'demo-'+name,name,planId:'main',zone:'Demo',x:45+(i%3)*293,y:88+Math.floor(i/3)*175,
        width:218,height:100,rotation:0,levels:[3,3],maxKg:160,ergoLimits:[15,12]
      }));
      const slots = [[0,2,1,600,3,1,100,.04],[0,2,2,700,2,1.5,200,.06],
        [0,1,1,100,1,1,30,.08],[1,1,1,200,2,1,50,.03],[3,1,1,80,1,1,40,.07],[4,2,2,90,1,1,30,.02]];
      await mutateCatalog((w,rows) => {
        w.plans=[{id:'main',name:'Almacén demo',width:900,height:430}];
        w.racks=racks;
        w.projects=[{name:'Proyecto Demo',color:'#518dff',codes:[],subs:[]}];
        for(const d of rows){
          const [index,n,p,pieces,containers,containerKg,piecesPerContainer,pieceKg]=slots[Number(d.part.slice(-1))-1];
          const r=racks[index];
          d.links=[{name:'Proyecto Demo',codes:[],subs:[]}];
          d.locations=[{rackId:r.id,rack:r.name,zone:r.zone,level:String(n),position:String(p),pieces,containers,containerKg,piecesPerContainer}];
          d.pieceKg=String(pieceKg);
        }
        return {warehouse:w,materials:rows};
      });
      await reload();
    });
    async function ready(selector){
      await page.locator(selector).first().waitFor({state:'visible'});
      await page.waitForFunction(sel => [...document.querySelectorAll(sel)].every(img=>img.complete && img.naturalWidth>0),selector);
    }
    async function frame(path,first,last) {
      const a=page.locator(first).first(), b=page.locator(last).first();
      await a.scrollIntoViewIfNeeded();
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const rect=await page.evaluate(([s,t])=>{
        const a=document.querySelector(s).getBoundingClientRect(),b=document.querySelector(t).getBoundingClientRect();
        const l=Math.min(a.left,b.left)+scrollX,r=Math.max(a.right,b.right)+scrollX,
              u=Math.min(a.top,b.top)+scrollY,d=Math.max(a.bottom,b.bottom)+scrollY;
        return {x:Math.floor(l),y:Math.floor(u),width:Math.ceil(r-l),height:Math.ceil(d-u)};
      },[first,last]);
      await page.screenshot({path:'screens/'+path+'.png',clip:rect,animations:'disabled'});
      console.log(path,rect);
    }
    await ready('#grid .card-image');
    await frame('catalogo','#grid .card:nth-child(1)','#grid .card:nth-child(2)');
    await page.locator('#warehouseNav').click();
    await page.locator('[data-rack-id="demo-A01"]').click();
    await frame('mapa','#warehousePlan','#warehousePlan');
    await page.getByRole('button',{name:'Estadísticas del rack',exact:true}).click();
    await ready('#rackPanel .occupied img');
    await frame('carga','#rackPanel .rack-weight-summary','#rackPanel .rack-level:first-child');
    await page.getByRole('button',{name:'Ergonomía',exact:true}).click();
    await ready('#rackPanel .occupied img');
    await frame('ergonomia','#rackPanel .rack-level:first-child','#rackPanel .rack-level:first-child');
    const details=await page.locator('#rackPanel .rack-level').first().innerText();
    if(!details.includes('Aceptable') || !details.includes('12 kg')) throw Error('Revisar el ejemplo de ergonomía.');
    console.log('Capturas listas');
  } finally { await browser.close(); }
})().catch(err=>{console.error(err);process.exitCode=1;});
