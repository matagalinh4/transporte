// Acessibilidade dos formulários e diálogos existentes, inclusive conteúdo dinâmico.
(() => {
  let active=null, previous=null, previousOverflow='';
  const focusable='button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href],[tabindex="0"]';
  function enhance(){
    document.querySelectorAll('label:not([for])').forEach(label=>{
      const next=label.nextElementSibling;
      if(next?.matches('input,select,textarea')&&next.id)label.htmlFor=next.id;
    });
    document.querySelectorAll('.msg').forEach(el=>{el.setAttribute('role','status');el.setAttribute('aria-live','polite');});
    document.querySelectorAll('nav button').forEach(el=>el.setAttribute('aria-current',el.classList.contains('active')?'page':'false'));
    const shown=[...document.querySelectorAll('.overlay:not(.hidden),.drawer:not(.hidden)')].at(-1);
    if(shown===active)return;
    if(active){active.removeAttribute('aria-modal');active.removeAttribute('role');}
    if(shown){
      if(!active){previous=document.activeElement;previousOverflow=document.body.style.overflow;document.body.style.overflow='hidden';}
      active=shown;shown.setAttribute('role','dialog');shown.setAttribute('aria-modal','true');
      const heading=shown.querySelector('h3,.drawer-head');
      if(heading){heading.id ||= shown.id+'Title';shown.setAttribute('aria-labelledby',heading.id);}
      shown.querySelector(focusable)?.focus();
    }else{active=null;document.body.style.overflow=previousOverflow;if(previous?.isConnected)previous.focus();previous=null;}
  }
  document.addEventListener('keydown',event=>{
    if(!active)return;
    if(event.key==='Escape'){
      const close=active.querySelector('#vmCancel,#umCancel,#inspClose,#confNo,#drawerBg');
      if(close){event.preventDefault();close.click();}
    }
    if(event.key==='Tab'){
      const els=[...active.querySelectorAll(focusable)].filter(el=>el.getClientRects().length);
      if(!els.length)return;
      const first=els[0],last=els.at(-1);
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
    }
  });
  new MutationObserver(enhance).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});
  enhance();
})();
