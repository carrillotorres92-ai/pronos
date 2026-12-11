// Uso: node grabar.js <html> <dir_cuadros> [fps]
const {chromium}=require('playwright'); const path=require('path'); const fs=require('fs');
(async()=>{
  const [html,dir,fpsA]=process.argv.slice(2); const fps=parseInt(fpsA||'30');
  fs.mkdirSync(dir,{recursive:true});
  const b=await chromium.launch(); const p=await b.newPage({viewport:{width:1080,height:1920}});
  await p.goto('file://'+path.resolve(html)); await p.evaluate(()=>document.fonts.ready); await p.waitForTimeout(1500);
  const total=await p.evaluate(()=>parseFloat(document.body.dataset.total));
  const n=Math.round(total*fps);
  for(let i=0;i<n;i++){
    await p.evaluate(t=>window.render(t), i/fps);
    await p.screenshot({path:path.join(dir,String(i).padStart(5,'0')+'.jpg'),type:'jpeg',quality:92});
  }
  await b.close(); console.log('cuadros',n);
})();
