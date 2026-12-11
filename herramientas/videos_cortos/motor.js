// Motor de escenas: cada .sc tiene data-s (inicio) y data-dur; cada .an data-d (retraso dentro de la escena).
// render(t) posiciona todas las animaciones CSS y los contadores en el segundo t (determinista, cuadro por cuadro).
(function(){
  const TOTAL = parseFloat(document.body.dataset.total);
  document.querySelectorAll('.sc').forEach(sc=>{
    const s=parseFloat(sc.dataset.s), d=parseFloat(sc.dataset.dur);
    sc.style.setProperty('--dur', d+'s'); sc.style.animationDelay = s+'s';
    sc.querySelectorAll('[data-d]').forEach(el=>{ el.style.animationDelay = (s+parseFloat(el.dataset.d))+'s'; });
    sc.querySelectorAll('[data-count]').forEach(el=>{ el.dataset.t0 = s+parseFloat(el.dataset.d||0); });
  });
  const ease=x=>1-Math.pow(1-x,3);
  window.render = function(t){
    document.getAnimations().forEach(a=>{ a.pause(); a.currentTime = t*1000; });
    document.querySelectorAll('[data-count]').forEach(el=>{
      const p=Math.max(0,Math.min(1,(t-parseFloat(el.dataset.t0))/parseFloat(el.dataset.durc||1.2)));
      const v=parseFloat(el.dataset.count)*ease(p), dec=parseInt(el.dataset.dec||0);
      let s=v.toFixed(dec); if(el.dataset.miles) s=Math.round(v).toLocaleString('en-US');
      el.textContent=(el.dataset.pre||'')+s+(el.dataset.suf||'');
    });
    const pr=document.querySelector('.prog i'); if(pr) pr.style.width=(100*t/TOTAL)+'%';
    if(window.extra) window.extra(t);
  };
})();
