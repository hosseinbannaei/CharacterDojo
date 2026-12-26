import * as THREE from 'three';
import { scalpRoot } from '../engine/hair/scalp';
import { emptyHairRecipe, newHairGuide, hairRecipeSchema, parseHairRecipe, serializeHairRecipe, HAIR_LAB_RECIPE_STORAGE_KEY,
  type HairRecipe, type HairGuide } from '../engine/hair/recipe';

function example():HairRecipe {
  const r=emptyHairRecipe(); r.coverage.enabled=true;
  const g=newHairGuide('cheek'); g.root={azimuth:-48,elevation:42};
  g.points=[[-.16,-.35,.08],[-.12,-.78,.12],[.05,-1.18,.10]];
  r.guides.push(g); return r;
}

export function createGuideOverlay(recipe:HairRecipe,id:string|undefined,point:number) {
  const group=new THREE.Group();
  const guide=recipe.guides.find(g=>g.id===id);
  if(guide) {
    const root=scalpRoot(guide.root.azimuth,guide.root.elevation,recipe.coverage.enabled ? recipe.coverage.volume : undefined);
    const points=[root,...guide.points.map(p=>p.map((v,i)=>v+root[i]))].map(p=>new THREE.Vector3(...p as [number,number,number]));
    const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),
      new THREE.LineBasicMaterial({color:0xffd48a,depthTest:false}));
    line.renderOrder=20; group.add(line);
    points.forEach((p,i)=>{
      const mesh=new THREE.Mesh(new THREE.SphereGeometry(i===point+1?.058:.038,10,8),
        new THREE.MeshBasicMaterial({color:i===0?0x78ddd0:i===point+1?0xffa65d:0xffdfab,depthTest:false}));
      mesh.position.copy(p); mesh.renderOrder=21;
      if (i > 0) mesh.userData = { pointIndex: i - 1 };
      group.add(mesh);
    });
  }
  return {group,dispose() {
    group.removeFromParent();
    group.traverse(o=>{
      if(o instanceof THREE.Mesh || o instanceof THREE.Line) {
        o.geometry.dispose(); (o.material as THREE.Material).dispose();
      }
    });
  }};
}

/** Committed numeric edits are validated and saved as portable recipe data. */
export function mountHairEditor(host:HTMLElement,onChange:()=>void) {
  let recipe=example(), status='', selected=recipe.guides[0].id, point=0;
  const undo:HairRecipe[]=[], redo:HairRecipe[]=[];
  try {
    const saved=localStorage.getItem(HAIR_LAB_RECIPE_STORAGE_KEY);
    if(saved) { recipe=parseHairRecipe(saved); selected=recipe.guides[0]?.id??''; }
  } catch { status='Saved recipe could not be read. The example is available.'; }
  function persist() {
    try { localStorage.setItem(HAIR_LAB_RECIPE_STORAGE_KEY,serializeHairRecipe(recipe)); }
    catch { status='Local save unavailable. Export JSON to keep your work.'; }
  }
  function commit(next:HairRecipe) {
    const result=hairRecipeSchema.safeParse(next);
    if(!result.success) { status='Invalid edit. Check the allowed ranges.'; render(); return; }
    undo.push(structuredClone(recipe)); if(undo.length>40) undo.shift(); redo.length=0;
    recipe=result.data; status=''; persist(); render(); onChange();
  }
  function edit(fn:(r:HairRecipe)=>void) { const next=structuredClone(recipe); fn(next); commit(next); }
  function current() { return recipe.guides.find(g=>g.id===selected); }
  function editGuide(fn:(g:HairGuide)=>void) { edit(r=>{ const g=r.guides.find(x=>x.id===selected); if(g) fn(g); }); }
  function freshId() {
    let n=1; while(recipe.guides.some(g=>g.id==='guide'+n)) n++;
    return 'guide'+n;
  }
  function render() {
    const guide=current();
    if(!guide && recipe.guides.length) { selected=recipe.guides[0].id; point=0; }
    const g=current();
    if(g) point=Math.min(point,g.points.length-1);
    const num=(label:string,key:string,value:number,min:number,max:number,step:number)=>
      `<label class="editor-number"><span>${label}</span><input type="number" data-field="${key}" min="${min}" max="${max}" step="${step}" value="${Number(value.toFixed(3))}"></label>`;
    const btn=(label:string,action:string,disabled=false)=>`<button type="button" data-action="${action}" ${disabled?'disabled':''}>${label}</button>`;
    host.innerHTML=`
      <div class="editor-heading"><h3>Guide editor</h3><span>Recipe v1</span></div>
      <div class="editor-actions">${btn('Empty','empty')}${btn('Example','example')}${btn('Undo','undo',!undo.length)}${btn('Redo','redo',!redo.length)}</div>
      <label class="editor-check"><input type="checkbox" data-field="coverage" ${recipe.coverage.enabled?'checked':''}> Crown coverage</label>
      ${recipe.coverage.enabled?`<div class="editor-grid">
        ${num('Part','part',recipe.coverage.part,-1,1,.05)}
        ${num('Front hem','frontHem',recipe.coverage.frontHem,-.4,.65,.05)}
        ${num('Rear hem','backHem',recipe.coverage.backHem,-1.3,.15,.05)}
        ${num('Volume','volume',recipe.coverage.volume,0.95,1.55,.01)}
      </div>`:''}
      <label class="editor-label">Selected guide
        <select data-field="guide">${recipe.guides.length?recipe.guides.map(x=>`<option value="${x.id}" ${x.id===selected?'selected':''}>${x.id}${x.visible?'':' (hidden)'}</option>`).join(''):'<option>No guides</option>'}</select>
      </label>
      <div class="editor-actions">${btn('Add','add',recipe.guides.length>=32)}${btn('Copy','copy',!g||recipe.guides.length>=32)}${btn('Mirror','mirror',!g||recipe.guides.length>=32)}${btn('Delete','delete',!g)}</div>
      ${g?`
        <label class="editor-check"><input type="checkbox" data-field="visible" ${g.visible?'checked':''}> Visible</label>
        <div class="editor-caption">Scalp root · degrees</div>
        <div class="editor-grid">${num('Azimuth','azimuth',g.root.azimuth,-180,180,1)}${num('Elevation','elevation',g.root.elevation,-10,85,1)}</div>
        <div class="editor-grid">
          ${num('Width','width',g.width,.025,.8,.01)}${num('Thickness','thickness',g.thickness,.05,1,.05)}
          ${num('Taper','taper',g.taper,.2,2,.05)}${num('Twist °','twist',g.twist,-180,180,5)}
        </div>
        <div class="editor-grid">
          <label class="editor-label">Section<select data-field="section">${['lens','wedge','ribbon'].map(x=>`<option ${x===g.section?'selected':''}>${x}</option>`).join('')}</select></label>
          <label class="editor-label">Form<select data-field="form">${['angular','soft'].map(x=>`<option ${x===g.form?'selected':''}>${x}</option>`).join('')}</select></label>
          <label class="editor-label">Motion group<select data-field="group">${[0,1,2].map(x=>`<option ${x===g.group?'selected':''}>${x}</option>`).join('')}</select></label>
          <label class="editor-label">Color<input type="color" data-field="color" value="${g.color}"></label>
        </div>
        <label class="editor-label">Control point
          <select data-field="point">${g.points.map((_,i)=>`<option value="${i}" ${i===point?'selected':''}>${i===g.points.length-1?'Tip':'Bend '+(i+1)}</option>`).join('')}</select>
        </label>
        <div class="editor-caption">Head-local offset from root</div>
        <div class="editor-grid">${['X','Y','Z'].map((x,i)=>num(x,'p'+i,g.points[point][i],-4,4,.05)).join('')}</div>
        <div class="editor-actions">${btn('Insert point','insert',g.points.length>=6)}${btn('Remove point','remove',g.points.length<=2)}</div>
      `:''}
      <div class="editor-actions">${btn('Download JSON','export')}</div>
      <details class="editor-portable"><summary>Portable recipe</summary>
        <div class="editor-actions">${btn('Import JSON','import')}</div>
        <textarea data-json aria-label="Recipe JSON" placeholder="Paste recipe JSON here"></textarea>
        <label class="editor-label">Load JSON file<input type="file" data-file accept=".json,application/json"></label>
      </details>
      <p class="editor-status" role="status"></p>`;
    host.querySelector('.editor-status')!.textContent=status;
  }
  host.addEventListener('change',async e=>{
    const el=e.target as HTMLInputElement|HTMLSelectElement;
    if(el instanceof HTMLInputElement && el.hasAttribute('data-file')) {
      const file=el.files?.[0]; if(!file) return;
      try {
        if(file.size>200000) throw new Error('Recipe exceeds the size limit');
        const next=parseHairRecipe(await file.text()); selected=next.guides[0]?.id??''; point=0; commit(next);
      } catch(err) { status=err instanceof Error?err.message:'Invalid JSON'; render(); }
      return;
    }
    const key=el.dataset.field; if(!key) return;
    if(key==='guide') { selected=el.value; point=0; render(); onChange(); return; }
    if(key==='point') { point=Number(el.value); render(); onChange(); return; }
    if(key==='coverage') { edit(r=>{r.coverage.enabled=(el as HTMLInputElement).checked;}); return; }
    if(['part','frontHem','backHem','volume'].includes(key)) {
      edit(r=>{r.coverage[key as 'part'|'frontHem'|'backHem'|'volume']=Number(el.value);}); return;
    }
    editGuide(g=>{
      if(key==='visible') g.visible=(el as HTMLInputElement).checked;
      else if(key==='azimuth'||key==='elevation') g.root[key]=Number(el.value);
      else if(key.startsWith('p') && /^p[0-2]$/.test(key)) g.points[point][Number(key[1])]=Number(el.value);
      else if(key==='width'||key==='thickness'||key==='taper'||key==='twist'||key==='group') g[key]=Number(el.value);
      else if(key==='section') g.section=el.value as HairGuide['section'];
      else if(key==='form') g.form=el.value as HairGuide['form'];
      else if(key==='color') g.color=el.value;
    });
  });
  host.addEventListener('click',e=>{
    const action=(e.target as HTMLElement).closest<HTMLButtonElement>('[data-action]')?.dataset.action;
    if(!action) return;
    if(action==='empty') { selected=''; point=0; commit(emptyHairRecipe()); }
    else if(action==='example') { const r=example(); selected=r.guides[0].id; point=0; commit(r); }
    else if(action==='undo'||action==='redo') {
      const source=action==='undo'?undo:redo, dest=action==='undo'?redo:undo;
      const next=source.pop(); if(!next) return;
      dest.push(structuredClone(recipe)); recipe=next; selected=recipe.guides[0]?.id??''; point=0;
      status=''; persist(); render(); onChange();
    } else if(action==='add') {
      const id=freshId(); selected=id; point=0; edit(r=>{r.guides.push(newHairGuide(id));});
    } else if(action==='copy'||action==='mirror') {
      const g=current(); if(!g) return;
      const copy=structuredClone(g), id=freshId(); copy.id=id;
      if(action==='mirror') {
        copy.root.azimuth=-copy.root.azimuth; copy.twist=-copy.twist;
        copy.points.forEach(p=>{p[0]=-p[0];});
      } else copy.root.azimuth=THREE.MathUtils.clamp(copy.root.azimuth+12,-180,180);
      selected=id; point=0; edit(r=>{r.guides.push(copy);});
    } else if(action==='delete') {
      const id=selected; selected=''; point=0; edit(r=>{r.guides=r.guides.filter(g=>g.id!==id);});
    } else if(action==='insert') {
      editGuide(g=>{
        const a=point?g.points[point-1]:[0,0,0], b=g.points[point];
        g.points.splice(point,0,a.map((v,i)=>(v+b[i])*.5) as [number,number,number]);
      });
    } else if(action==='remove') {
      editGuide(g=>{g.points.splice(point,1); point=Math.max(0,point-1);});
    } else if(action==='export') {
      const json=serializeHairRecipe(recipe);
      const url=URL.createObjectURL(new Blob([json],{type:'application/json'}));
      const a=document.createElement('a'); a.href=url; a.download=recipe.id+'.hair.json'; a.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
      host.querySelector<HTMLTextAreaElement>('[data-json]')!.value=json;
    } else if(action==='import') {
      try {
        const next=parseHairRecipe(host.querySelector<HTMLTextAreaElement>('[data-json]')!.value);
        selected=next.guides[0]?.id??''; point=0; commit(next);
      } catch(err) { status=err instanceof Error?err.message:'Invalid JSON'; render(); }
    }
  });
  render();
  return {
    get recipe(){return recipe;},
    get selected(){return selected;},
    get point(){return point;},
    loadRecipe(next: HairRecipe) {
      selected = next.guides[0]?.id ?? '';
      point = 0;
      commit(structuredClone(next));
    },
    selectGuide(id: string) {
      if (selected === id || !recipe.guides.some((guide) => guide.id === id)) return;
      selected = id;
      point = 0;
      render();
      onChange();
    },
    selectPoint(index: number) {
      const g = current();
      if (!g) return;
      point = Math.max(0, Math.min(g.points.length - 1, index));
      render();
      onChange();
    },
    setPoint(index: number, value: [number, number, number], commitToHistory = true, baseRecipe?: HairRecipe) {
      const clamp = (v: number) => Math.max(-4, Math.min(4, Number(v.toFixed(3))));
      const nextVec: [number, number, number] = [clamp(value[0]), clamp(value[1]), clamp(value[2])];
      if (commitToHistory) {
        const next = structuredClone(baseRecipe ?? recipe);
        const g = next.guides.find(x => x.id === selected);
        if (!g || !g.points[index]) return;
        g.points[index] = nextVec;
        if (baseRecipe) {
          undo.push(structuredClone(baseRecipe));
          if (undo.length > 40) undo.shift();
          redo.length = 0;
          const result = hairRecipeSchema.safeParse(next);
          if (!result.success) { status = 'Invalid edit. Check the allowed ranges.'; render(); return; }
          recipe = result.data; status = ''; persist(); render(); onChange();
        } else {
          commit(next);
        }
      } else {
        const g = current();
        if (!g || !g.points[index]) return;
        g.points[index] = nextVec;
        render();
        onChange();
      }
    },
  };
}
