const assert = require('node:assert/strict');
const {mkdir} = require('node:fs/promises');
const {randomInt} = require('node:crypto');
const {chromium} = require('playwright-core');

(async()=>{
  const browser = await chromium.launch({channel:'chrome'});
  try {
    await mkdir('verification',{recursive:true});
    const page = await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce',serviceWorkers:'block'});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto('http://127.0.0.1:4173',{waitUntil:'load'});
    const tabs=page.getByRole('tab');
    assert.deepEqual(await tabs.allTextContents(),['Catálogo','Mapa','Carga','Ergonomía']);
    const tour=page.locator('.tour-shell');
    for(const [i,label] of ['Catálogo','Mapa','Carga','Ergonomía'].entries()){
      const tab=page.getByRole('tab',{name:label,exact:true});
      await tab.click();
      const panel=page.getByRole('tabpanel');
      assert.equal(await panel.count(),1);
      assert.equal(await panel.getAttribute('aria-labelledby'),await tab.getAttribute('id'));
      const image=panel.locator('img');
      assert(await image.evaluate(async img=>{await img.decode();return img.naturalWidth>600&&img.naturalHeight>250;}));
      assert.equal(await page.locator('#entryCredentials input').first().isVisible(),true);
      await panel.getByRole('button').click();
      assert.equal(await page.locator('#tourZoom').evaluate(d=>d.open),true);
      assert.equal(await page.locator('#tourZoom img').getAttribute('src'), await image.getAttribute('src'));
      if(i%2) await page.locator('#tourZoom').getByRole('button',{name:'Cerrar'}).click(); else await page.keyboard.press('Escape');
      assert.equal(await page.locator('#tourZoom').evaluate(d=>d.open),false);
      assert(await panel.getByRole('button').evaluate(b=>b===document.activeElement));
    }
    const first=tabs.first();
    await first.focus();await page.keyboard.press('End');assert.equal(await tabs.nth(3).getAttribute('aria-selected'),'true');
    await page.keyboard.press('ArrowRight');assert.equal(await first.getAttribute('aria-selected'),'true');
    await page.keyboard.press('ArrowLeft');assert.equal(await tabs.nth(3).getAttribute('aria-selected'),'true');
    await page.keyboard.press('Home');assert.equal(await first.getAttribute('aria-selected'),'true');
    assert.equal((await page.evaluate(()=>indexedDB.databases())).length,0);
    const galleryAssets=await tour.locator('.tour-frame img').evaluateAll(images=>images.map(i=>i.src));
    const credentials=page.locator('#entryCredentials form').first(), user='Cuenta de prueba', pin=String(randomInt(100000,1000000));
    await credentials.getByLabel('Usuario',{exact:true}).fill(user);
    await credentials.getByLabel('PIN de 6 dígitos',{exact:true}).fill(pin);
    await credentials.getByLabel('Confirmar PIN',{exact:true}).fill(pin);
    await credentials.getByRole('button',{name:'Crear cuenta e ingresar'}).click();
    await page.getByRole('button',{name:'Cargar ejemplos ficticios'}).click();
    await page.waitForFunction(()=>document.querySelectorAll('#grid .card').length===6);
    assert.equal(await tour.isVisible(),false);
    await page.locator('#logoutNav').click();
    await page.getByRole('heading',{name:'Iniciar sesión',exact:true}).waitFor();
    assert.deepEqual(await tour.locator('.tour-frame img').evaluateAll(images=>images.map(i=>i.src)),galleryAssets);
    assert.equal(await page.locator('.shell').isVisible(),false);
    for(const [width,height] of [[1440,900],[1366,768],[1024,768],[768,900],[701,650],[390,844],[320,640]]){
      await page.setViewportSize({width,height});
      const bounds=await page.evaluate(()=>{
        const rect=el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,height:r.height,width:r.width};};
        return { page:document.documentElement.scrollWidth, screen:innerWidth, nav:rect(document.querySelector('.tour-tabs')), end:rect(document.querySelector('.tour-tabs button:last-child')), pin:rect(document.querySelector('#entryCredentials input[inputmode=numeric]')), frame:rect(document.querySelector('.tour-slide:not([hidden]) .tour-frame')), scene:rect(document.querySelector('.entry-scene')) };
      });
      assert(bounds.page <= width+1,JSON.stringify({width,bounds}));
      assert(bounds.end.right<=bounds.scene.right+1,JSON.stringify({width,bounds}));
      assert(bounds.pin.left>=0 && bounds.pin.right<=width,JSON.stringify({width,bounds}));
      assert(bounds.pin.top<height || width<=320,JSON.stringify({width,bounds}));
      assert(bounds.frame.width>95 && bounds.frame.height>65,JSON.stringify({width,bounds}));
      if(width===1440 || width===390) await page.screenshot({path:'verification/inicio-'+width+'.jpg',type:'jpeg',quality:83});
    }
    await page.setViewportSize({width:1440,height:900});
    await credentials.getByLabel('Usuario',{exact:true}).fill(user);
    await credentials.getByLabel('PIN de 6 dígitos',{exact:true}).fill(pin);
    await credentials.getByRole('button',{name:'Ingresar',exact:true}).click();
    await page.locator('#grid .card').first().waitFor();
    assert.deepEqual(errors,[]);
    console.log('Verificados los cuatro paneles, ampliación, teclado, foco y siete tamaños. Alta, cierre de sesión y reingreso funcionan.');
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
