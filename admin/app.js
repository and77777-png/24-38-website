/* EscoCarS / GitHub-backed content editor — credentials in memory only. */
(() => {
  'use strict';
  const REPO = 'and77777-png/24-38-website';
  const API = 'https://api.github.com/repos/' + REPO;
  const MAIN = 'main';
  const docPaths = ['index.html','projects.html','services.html','shop.html','video.html','contacts.html','privacy.html','assets/map.js','assets/works/manifest.json','assets/admin-settings.json'];
  const htmlPaths = docPaths.filter(x=>x.endsWith('.html'));
  const categories = {ppf:'Бронеплёнка',ceramic:'Нанокерамика',polish:'Полировка кузова',restoration:'Реставрация ЛКП',glass:'Полировка стёкол',tint:'Тонировка',optics:'Оптика',wheels:'Окраска дисков',bodywork:'Кузовные работы',detailing:'Детейлинг кузова',glassrepair:'Ремонт стёкол',soundproof:'Шумоизоляция',pdr:'Удаление вмятин',anticorrosion:'Антикоррозийная обработка'};
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const bytes = data => new TextEncoder().encode(data);
  const decode = base64 => {
    const str=atob(base64.replace(/\s/g,'')), raw=Uint8Array.from(str,c=>c.charCodeAt(0));
    return new TextDecoder().decode(raw);
  };
  const base64Of = buffer => {
    const arr = new Uint8Array(buffer); let binary='';
    for(let i=0;i<arr.length;i+=16384)binary+=String.fromCharCode(...arr.subarray(i,i+16384));
    return btoa(binary);
  };
  let token=null, docs={}, draft=null, originals='', newImages=new Map(), previews=new Set(), dirty=false, busy=false;
  const notice=(target,message,error=false)=>{
    const el=$(target);el.textContent=message;el.classList.toggle('error',error);el.classList.toggle('success',!error && !!message);
  };
  async function api(path,method='GET',body=null) {
    if(!token)throw Error('Сначала подключите GitHub.');
    const response=await fetch(API+path,{
      method,
      headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json',
        'X-GitHub-Api-Version':'2022-11-28',...(body?{'Content-Type':'application/json'}:{})},
      ...(body?{body:JSON.stringify(body)}:{})
    });
    if(!response.ok){
      const payload=await response.json().catch(()=>({}));
      if(response.status===401||response.status===403)throw Error('GitHub не разрешил запрос. Проверьте права токена на Contents: Read and write.');
      if(response.status===409||response.status===422)throw Error('Изменился репозиторий или возник конфликт. Обновите данные, затем повторите.');
      throw Error('GitHub '+response.status+': '+String(payload.message||response.statusText));
    }
    return response.json();
  }
  function matchPhone(phone){
    const digits=String(phone||'').replace(/\D/g,'');
    let ten=digits;
    if(digits.length===11&&(digits[0]==='7'||digits[0]==='8'))ten=digits.slice(1);
    if(!/^\d{10}$/.test(ten))throw Error('Введите номер в формате +7 (999) 123-45-67');
    return {display:'+7 ('+ten.slice(0,3)+') '+ten.slice(3,6)+'-'+ten.slice(6,8)+'-'+ten.slice(8),
      tel:'+7'+ten};
  }
  function settingsFromSite(index,manifest){
    const lead=index.match(/<h1>СТУДИЯ<br>ОКЛЕЙКИ И<br><strong>ДЕТЕЙЛИНГА<\/strong><\/h1><p>([\s\S]*?)<\/p>/);
    const hero=index.match(/hero-photo-layer" aria-hidden="true"><img src="([^"]+)"/);
    const featured=[...index.matchAll(/class="works-home-card" href="projects\.html#([^"]+)"/g)].map(m=>m[1]);
    const slugFor=id=>manifest.items.find(x=>cardId(x)===id)?.slug;
    return {heroImage:hero?.[1]||manifest.items[0]?.image||'',
      heroLead:lead?unescapeHtml(lead[1]):'',featured:featured.map(slugFor).filter(Boolean)};
  }
  function unescapeHtml(s){const t=document.createElement('textarea');t.innerHTML=s;return t.value;}
  function cardId(item){
    const last=String(item.slug).match(/-(\d{4})$/);
    if(last)return 'work-new-'+last[1];
    if(Number.isInteger(item.sourcePhoto))return 'work-'+item.sourcePhoto;
    return 'work-'+String(item.slug).replace(/[^a-z0-9-]/gi,'');
  }
  function readServices(html){
    const pieces=[...html.matchAll(/<article class="service-item"[^>]*>[\s\S]*?<\/article>/g)];
    if(!pieces.length)throw Error('На странице услуг не найдены карточки.');
    return pieces.map((match,i)=>{
      const title=match[0].match(/<h3>([\s\S]*?)<\/h3>/), desc=match[0].match(/<p>([\s\S]*?)<\/p>/);
      return {id:i===0?'bron-wrap':'',title:unescapeHtml(title?.[1]||''),description:unescapeHtml(desc?.[1]||'')};
    });
  }
  function existingPhones(mapJs){
    const matches=[...mapJs.matchAll(/phone:"([^"]+)",\s*tel:"tel:([^"]+)"/g)];
    if(matches.length!==2)throw Error('Не удалось определить телефоны филиалов из карты.');
    return matches.map(m=>({display:m[1],tel:m[2]}));
  }
  async function fetchDocument(path){
    try{
      const data=await api('/contents/'+path+'?ref='+MAIN);
      if(data.encoding!=='base64')throw Error('Неподдерживаемый формат файла: '+path);
      return {content:decode(data.content),sha:data.sha};
    }catch(err){
      if(path==='assets/admin-settings.json' && /GitHub 404/.test(err.message))return {content:null,sha:null};
      throw err;
    }
  }
  async function load() {
    if(busy)return;
    busy=true;$('login').disabled=true;notice('loginStatus','Проверяю доступ и загружаю текущую версию сайта…');
    try{
      const fetched=await Promise.all(docPaths.map(fetchDocument));
      docs=Object.fromEntries(docPaths.map((p,i)=>[p,fetched[i]]));
      const manifest=normalizeManifest(JSON.parse(docs['assets/works/manifest.json'].content));
      if(!Array.isArray(manifest.items))throw Error('Неизвестный формат фотогалереи.');
      const initialSettings=settingsFromSite(docs['index.html'].content,manifest);
      const saved=docs['assets/admin-settings.json'].content?JSON.parse(docs['assets/admin-settings.json'].content):{};
      const phones=existingPhones(docs['assets/map.js'].content);
      draft={manifest:structuredClone(manifest),services:readServices(docs['services.html'].content),
        settings:{...initialSettings,...saved},phones:phones.map(x=>x.display)};
      originals=JSON.stringify(draft);
      clearPreviews();newImages.clear();dirty=false;markDirty(false);
      $('connect').hidden=true;$('editor').hidden=false;
      $('repoInfo').textContent=REPO+' · '+MAIN;
      renderAll();
      notice('status','Текущие данные загружены. Изменения публикуются только после нажатия кнопки.');
      notice('loginStatus','');
    }catch(e){token=null;notice('loginStatus',e.message,true);}
    finally{busy=false;$('login').disabled=false;}
  }
  function markDirty(value=true){
    dirty=value;
    $('publish').disabled=!dirty || busy;
    $('draftLabel').textContent=dirty?'Есть неопубликованные изменения':'Нет неопубликованных правок';
  }
  function clearPreviews(){previews.forEach(URL.revokeObjectURL);previews.clear();}
  function normalizeManifest(manifest){
    if(!Array.isArray(manifest.items))throw Error('Неизвестный формат галереи.');
    if(!Array.isArray(manifest.categories))manifest.categories=[];
    for(const item of manifest.items){
      if(!manifest.categories.some(c=>c.id===item.category))
        manifest.categories.push({id:item.category,name:categoryName(item.category)||item.category,coverSlug:''});
    }
    for(const cat of manifest.categories){cat.name=String(cat.name||'').trim()||cat.id;cat.coverSlug=String(cat.coverSlug||'');}
    for(const item of manifest.items)item.categoryLabel=manifest.categories.find(c=>c.id===item.category)?.name||item.categoryLabel;
    return manifest;
  }
  function categoryName(id){return draft.manifest.categories.find(c=>c.id===id)?.name||categories[id]||id;}
  function categoryOptions(selected){
    return draft.manifest.categories.map(cat=>'<option value="'+esc(cat.id)+'"'+(selected===cat.id?' selected':'')+'>'+esc(cat.name)+'</option>').join('');
  }
  function renderAll(){renderPhotos();renderCategories();renderServices();renderHero();renderContacts();}
  function renderPhotos(){
    const items=draft.manifest.items;
    $('photoCount').textContent=String(items.length);
    const fragment=document.createDocumentFragment();
    items.forEach((item,index)=>{
      const el=document.createElement('article');
      el.className='item';el.dataset.index=index;
      const preview=newImages.get(item.slug)?.preview||('../'+item.thumbnail);
      el.innerHTML=
      '<img class="item-photo" alt="'+esc(item.title)+'" src="'+esc(preview)+'" loading="lazy">'+
      '<div class="item-fields"><div class="field"><label>Название работы</label><input data-field="title" maxlength="100" value="'+esc(item.title)+'"></div>'+
      '<div class="field"><label>Категория</label><select data-field="category">'+categoryOptions(item.category)+'</select></div>'+
      '<div class="field"><label>Подпись к фотографии</label><textarea data-field="description" maxlength="500">'+esc(item.description)+'</textarea></div>'+
      '<div class="item-actions"><label class="check"><input type="checkbox" data-field="featured" '+(draft.settings.featured.includes(item.slug)?'checked':'')+'> На главной</label>'+
      '<button type="button" data-move="up" class="iconbtn" aria-label="Поднять карточку">↑</button>'+
      '<button type="button" data-move="down" class="iconbtn" aria-label="Опустить карточку">↓</button>'+
      '<button type="button" data-remove class="iconbtn remove">Убрать</button></div></div>';
      fragment.appendChild(el);
    });
    $('photoList').replaceChildren(fragment);
  }
  function renderCategories(){
    const cats=draft.manifest.categories;
    $('categoryCount').textContent=String(cats.length);
    const picker=$('uploadCategory'),selected=picker.value;
    picker.replaceChildren();
    for(const cat of cats){const option=document.createElement('option');option.value=cat.id;option.textContent=cat.name;picker.append(option);}
    if(cats.some(cat=>cat.id===selected))picker.value=selected;
    const fragment=document.createDocumentFragment();
    cats.forEach((cat,index)=>{
      const assigned=draft.manifest.items.filter(item=>item.category===cat.id);
      const cover=assigned.find(item=>item.slug===cat.coverSlug)||assigned[0];
      const preview=cover?(newImages.get(cover.slug)?.preview||'../'+cover.thumbnail):'';
      const el=document.createElement('article');el.className='item album-item';el.dataset.index=index;
      const options='<option value="">Автоматически: первое фото</option>'+assigned.map(item=>
        '<option value="'+esc(item.slug)+'"'+(cat.coverSlug===item.slug?' selected':'')+'>'+esc(item.title||item.sourcePhoto||'Фото')+'</option>'
      ).join('');
      el.innerHTML=(preview?'<img class="item-photo" src="'+esc(preview)+'" alt="" loading="lazy">':'<div class="album-placeholder">Пока без фото</div>')+
        '<div class="item-fields"><div class="field"><label>Название альбома</label><input data-category-field="name" maxlength="80" value="'+esc(cat.name)+'"></div>'+
        '<div class="field"><label>Обложка</label><select data-category-field="coverSlug">'+options+'</select></div>'+
        '<p class="small">'+assigned.length+' фото · ID: '+esc(cat.id)+'</p>'+
        '<div class="item-actions"><button type="button" data-category-move="up" class="iconbtn">↑ Выше</button>'+
        '<button type="button" data-category-move="down" class="iconbtn">↓ Ниже</button>'+
        '<button type="button" data-category-delete class="iconbtn remove">Удалить папку</button></div></div>';
      fragment.appendChild(el);
    });
    $('categoryList').replaceChildren(fragment);
  }
  function categoryAction(event){
    const row=event.target.closest('[data-index]');if(!row)return;
    const index=Number(row.dataset.index),cats=draft.manifest.categories,cat=cats[index];if(!cat)return;
    if(event.target.closest('[data-category-delete]')){
      if(draft.manifest.items.some(item=>item.category===cat.id)){
        notice('status','Сначала перенесите фотографии из «'+cat.name+'» в другой альбом.',true);return;
      }
      if(!window.confirm('Удалить пустой альбом «'+cat.name+'»?'))return;
      cats.splice(index,1);renderCategories();renderPhotos();markDirty();return;
    }
    const dir=event.target.closest('[data-category-move]')?.dataset.categoryMove;
    if(dir){const to=dir==='up'?index-1:index+1;
      if(to>=0&&to<cats.length){[cats[index],cats[to]]=[cats[to],cats[index]];renderCategories();renderPhotos();markDirty();}
    }
  }
  function categoryChange(event){
    const row=event.target.closest('[data-index]');if(!row)return;
    const cat=draft.manifest.categories[Number(row.dataset.index)];if(!cat)return;
    const field=event.target.dataset.categoryField;
    if(field==='name'){
      const name=event.target.value.trim();
      if(!name){event.target.value=cat.name;notice('status','Название категории не может быть пустым.',true);return;}
      if(draft.manifest.categories.some(other=>other.id!==cat.id&&other.name.toLocaleLowerCase('ru')===name.toLocaleLowerCase('ru'))){
        event.target.value=cat.name;notice('status','Такое название категории уже существует.',true);return;
      }
      cat.name=name;
      draft.manifest.items.filter(item=>item.category===cat.id).forEach(item=>item.categoryLabel=name);
      renderPhotos();
    }else if(field==='coverSlug')cat.coverSlug=event.target.value;
    else return;
    renderCategories();markDirty();
  }
  function addCategory(){
    if(draft.manifest.categories.length>=100){notice('status','Не более 100 категорий.',true);return;}
    const cats=draft.manifest.categories;let name='Новая категория',i=2;
    while(cats.some(x=>x.name.toLocaleLowerCase('ru')===name.toLocaleLowerCase('ru')))name='Новая категория '+i++;
    cats.push({id:'album-'+crypto.randomUUID().slice(0,10),name,coverSlug:''});
    renderCategories();renderPhotos();markDirty();
    notice('status','Альбом создан. Переименуйте его и добавьте фотографии во вкладке «Фотогалерея».');
  }
  function renderServices(){
    const fragment=document.createDocumentFragment();
    draft.services.forEach((entry,index)=>{
      const el=document.createElement('article');el.className='item service-item';el.dataset.index=index;
      el.innerHTML='<span class="service-number">Услуга № '+String(index+1).padStart(2,'0')+'</span>'+
        '<div class="field"><label>Название услуги</label><input data-field="title" maxlength="110" value="'+esc(entry.title)+'"></div>'+
        '<div class="field"><label>Описание</label><textarea data-field="description" maxlength="450">'+esc(entry.description)+'</textarea></div>'+
        '<div class="item-actions"><button type="button" data-move="up" class="iconbtn">↑ Выше</button><button type="button" data-move="down" class="iconbtn">↓ Ниже</button><button type="button" data-remove class="iconbtn remove">Удалить услугу</button></div>';
      fragment.appendChild(el);
    });$('serviceList').replaceChildren(fragment);
  }
  function renderHero(){
    const items=draft.manifest.items;
    const sel=$('heroSelect');sel.replaceChildren();
    items.forEach(item=>{
      const option=document.createElement('option');option.value=item.image;
      option.textContent=item.title;sel.append(option);
    });
    if(items.some(x=>x.image===draft.settings.heroImage))sel.value=draft.settings.heroImage;
    else {draft.settings.heroImage=items[0]?.image||'';sel.value=draft.settings.heroImage;}
    $('heroLead').value=draft.settings.heroLead;
    updateHeroPreview();
  }
  function updateHeroPreview(){
    const selected=draft.manifest.items.find(x=>x.image===$('heroSelect').value);
    const src=selected?(newImages.get(selected.slug)?.preview || '../'+selected.image):'';
    $('heroPreview').style.backgroundImage=src?'url("'+src.replace(/["\\]/g,'')+'")':'none';
  }
  function renderContacts(){
    $('phone1').value=draft.phones[0];$('phone2').value=draft.phones[1];
  }
  function applyListChanges(type,event){
    const row=event.target.closest('[data-index]');if(!row)return;
    const index=Number(row.dataset.index);
    const arr=type==='photo'?draft.manifest.items:draft.services;
    const entry=arr[index];if(!entry)return;
    const field=event.target.dataset.field;
    if(field==='featured'){
      if(event.target.checked && !draft.settings.featured.includes(entry.slug))draft.settings.featured.push(entry.slug);
      if(!event.target.checked)draft.settings.featured=draft.settings.featured.filter(x=>x!==entry.slug);
    } else if(field==='category'){
      entry.category=event.target.value;entry.categoryLabel=categoryName(entry.category);renderCategories();
    } else if(field==='title'||field==='description'){
      entry[field]=event.target.value;
    } else return;
    markDirty();
  }
  function listAction(type,event){
    const row=event.target.closest('[data-index]');if(!row)return;
    const index=Number(row.dataset.index),arr=type==='photo'?draft.manifest.items:draft.services;
    if(event.target.closest('[data-remove]')){
      const entry=arr[index];
      if(!window.confirm('Убрать «'+entry.title+'» из сайта? Файл останется в истории GitHub.'))return;
      arr.splice(index,1);
      if(type==='photo'){
        draft.settings.featured=draft.settings.featured.filter(x=>x!==entry.slug);
        if(draft.settings.heroImage===entry.image)draft.settings.heroImage=arr[0]?.image||'';
        newImages.delete(entry.slug);renderPhotos();renderCategories();renderHero();
      }else renderServices();
      markDirty();return;
    }
    const move=event.target.closest('[data-move]')?.dataset.move;
    if(move){const to=move==='up'?index-1:index+1;
      if(to>=0&&to<arr.length){[arr[index],arr[to]]=[arr[to],arr[index]];type==='photo'?renderPhotos():renderServices();markDirty();}
    }
  }
  async function convert(file,maxEdge,quality){
    const bitmap=await createImageBitmap(file,{imageOrientation:'from-image'});
    try{
      const ratio=Math.min(1,maxEdge/Math.max(bitmap.width,bitmap.height));
      const canvas=document.createElement('canvas');
      canvas.width=Math.max(1,Math.round(bitmap.width*ratio));canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
      canvas.getContext('2d',{alpha:false}).drawImage(bitmap,0,0,canvas.width,canvas.height);
      const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Не удалось обработать фото')),'image/webp',quality));
      if(blob.type!=='image/webp')throw Error('Этот браузер не поддерживает сохранение WebP');
      return {blob,width:canvas.width,height:canvas.height};
    }finally{bitmap.close();}
  }
  async function addPictures(files){
    if(!files.length)return;
    notice('status','Подготавливаю изображения для загрузки…');
    try{
      for(const file of files){
        if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Поддерживаются только JPEG, PNG и WebP.');
        if(file.size>16*1024*1024)throw Error('Фото '+file.name+' больше 16 МБ. Уменьшите файл.');
        const large=await convert(file,1600,.82),small=await convert(file,480,.72);
        const slug='custom-'+crypto.randomUUID().slice(0,12);
        const chosen=draft.manifest.categories.find(cat=>cat.id===$('uploadCategory').value)||draft.manifest.categories[0];
        if(!chosen)throw Error('Сначала создайте хотя бы один альбом.');
        const entry={slug,sourcePhoto:file.name,category:chosen.id,categoryLabel:chosen.name,
          title:file.name.replace(/\.[^.]+$/,'').replace(/[_-]+/g,' ').slice(0,100),
          description:'Фотография выполненной работы студии EscoCarS.',
          image:'assets/works/'+slug+'.webp',thumbnail:'assets/works/'+slug+'-sm.webp',
          width:large.width,height:large.height};
        const preview=URL.createObjectURL(small.blob);previews.add(preview);
        newImages.set(slug,{large:large.blob,small:small.blob,preview});
        draft.manifest.items.unshift(entry);
      }
      renderPhotos();renderCategories();renderHero();markDirty();
      notice('status','Фото подготовлены. Укажите названия работ и категории, затем нажмите «Опубликовать».');
    }catch(e){notice('status',e.message,true);}
    finally{$('files').value='';}
  }
  function renderPortfolio(){
    if(!draft.manifest.items.length)throw Error('Фотогалерея не может быть пустой.');
    const items=draft.manifest.items;
    const codes=[...new Set(items.map(x=>x.category))];
    const list=['ppf','ceramic','polish','restoration','glass','tint','optics','wheels','bodywork','detailing','glassrepair','soundproof','pdr','anticorrosion',...codes].filter((x,i,a)=>a.indexOf(x)===i&&codes.includes(x));
    const buttons='<button class="works-filter active" type="button" data-work-filter="all" aria-pressed="true">ВСЕ РАБОТЫ</button>';
    const cards=items.map((item,i)=>{
      const title=esc(item.title||''),desc=esc(item.description||''),id=cardId(item),hasTitle=Boolean(String(item.title||'').trim());
      return '<article class="works-card'+(hasTitle?'':' works-card--photo-only')+'" id="'+id+'" data-work-category="'+esc(item.category)+'">'+
        '<button type="button" class="works-image-button" data-work-open="'+i+'" aria-label="Открыть фотографию: '+(title||'автомобиля в студии')+'">'+
        '<img src="'+esc(item.image)+'" srcset="'+esc(item.thumbnail)+' 380w, '+esc(item.image)+' 900w" sizes="(max-width: 620px) calc(100vw - 34px), (max-width: 900px) 48vw, 31vw" alt="'+(title?title+'. '+desc:'Автомобиль в студии EscoCarS')+'" loading="lazy" decoding="async" width="'+(item.width||900)+'" height="'+(item.height||1600)+'">'+
        '<span class="works-zoom" aria-hidden="true">↗</span></button>'+(hasTitle?'<div class="works-card-info"><h3>'+title+'</h3></div>':'')+'</article>';
    }).join('');
    let page=docs['projects.html'].content;
    const filterOpen='<div class="works-filters" role="group" aria-label="Фильтр фотографий работ">';
    const gridOpen='<div class="works-grid" id="works-grid">';
    const filterStart=page.indexOf(filterOpen),gridStart=page.indexOf(gridOpen,filterStart),noteStart=page.indexOf('<p class="works-small-note">',gridStart);
    if(filterStart===-1||gridStart===-1||noteStart===-1)throw Error('Не удалось найти галерею в projects.html.');
    const endFilter=page.indexOf('</div></div>',filterStart);
    if(endFilter===-1||endFilter>gridStart)throw Error('Изменился шаблон фильтров галереи.');
    page=page.slice(0,filterStart)+filterOpen+buttons+'</div></div>'+gridOpen+cards+'</div>'+
      page.slice(noteStart).replace(/<p class="works-small-note">[\s\S]*?<\/p>/,
        '<p class="works-small-note">В подборке '+items.length+' реальных фотографий работ и процессов студии EscoCarS.</p>');
    return page;
  }
  function renderHomepage(){
    let html=docs['index.html'].content;
    const selected=draft.manifest.items.find(x=>x.image===draft.settings.heroImage);
    if(!selected)throw Error('Для главной выберите существующую фотографию.');
    const imageTag='<div class="hero-photo hero-photo-layer" aria-hidden="true"><img src="'+esc(selected.image)+'" alt="" width="'+(selected.width||900)+'" height="'+(selected.height||1600)+'" fetchpriority="high" decoding="async"></div>';
    const pattern=/<div class="hero-photo hero-photo-layer" aria-hidden="true">[\s\S]*?<\/div>/;
    if(!pattern.test(html))throw Error('Не найден фотоблок главной страницы.');
    html=html.replace(pattern,imageTag);
    const heroText=/(<h1>СТУДИЯ<br>ОКЛЕЙКИ И<br><strong>ДЕТЕЙЛИНГА<\/strong><\/h1><p>)[\s\S]*?(<\/p>)/;
    if(!heroText.test(html))throw Error('Не найден текст главной страницы.');
    html=html.replace(heroText,(_,before,after)=>before+esc(draft.settings.heroLead)+after);
    const featured=draft.settings.featured.map(slug=>draft.manifest.items.find(x=>x.slug===slug)).filter(item=>item&&String(item.title||'').trim()).slice(0,3);
    draft.manifest.items.forEach(item=>{if(featured.length<3&&!featured.includes(item)&&String(item.title||'').trim())featured.push(item);});
    const homeGrid=featured.map(item=>
      '<a class="works-home-card" href="projects.html#'+cardId(item)+'"><img src="'+esc(item.image)+'" srcset="'+esc(item.thumbnail)+' 380w, '+esc(item.image)+' 900w" sizes="(max-width: 620px) calc(100vw - 34px), (max-width: 900px) 47vw, 33vw" width="'+(item.width||900)+'" height="'+(item.height||1600)+'" loading="lazy" decoding="async" alt="'+esc(item.title)+'"><div class="works-home-card-body"><span>'+esc(item.categoryLabel||categories[item.category])+'</span><h3>'+esc(item.title)+'</h3><span class="works-home-arrow" aria-hidden="true">↗</span></div></a>'
    ).join('');
    const open='<div class="works-home-grid">',close='<div class="works-home-footer">';
    const start=html.indexOf(open),end=html.indexOf(close,start);
    if(start===-1||end===-1)throw Error('Не удалось обновить карточки главной страницы.');
    html=html.slice(0,start)+open+homeGrid+'</div>'+html.slice(end);
    return html;
  }
  function renderServicesPage(){
    let html=docs['services.html'].content;
    const start=html.indexOf('<div class="service-table">'),end=html.indexOf('</div></div></section>',start);
    if(start===-1||end===-1)throw Error('Не найдена таблица услуг.');
    if(!draft.services.length)throw Error('Добавьте хотя бы одну услугу.');
    const cards=draft.services.map((x,i)=>
      '<article class="service-item"'+(x.id==='bron-wrap'?' id="bron-wrap"':'')+'><span class="n">'+String(i+1).padStart(2,'0')+'</span><div><h3>'+esc(x.title)+'</h3><p>'+esc(x.description)+'</p></div><button type="button" data-contact="'+esc(x.title)+'">ОБСУДИТЬ ↗</button></article>'
    ).join('');
    return html.slice(0,start)+'<div class="service-table">'+cards+html.slice(end);
  }
  function replacePhones(content,previous,current){
    let next=content;
    const changes=[];
    for(let i=0;i<2;i++){
      const old=previous[i],now=current[i];
      if(old.display!==now.display)changes.push([old.display,now.display]);
      if(old.tel!==now.tel)changes.push([old.tel,now.tel]);
    }
    changes.forEach(([old],i)=>{next=next.split(old).join('__24_38_PHONE_PLACEHOLDER_'+i+'__');});
    changes.forEach(([,replacement],i)=>{next=next.split('__24_38_PHONE_PLACEHOLDER_'+i+'__').join(replacement);});
    return next;
  }
  async function publish(){
    if(busy||!dirty)return;
    if(!window.confirm('Опубликовать изменения на GitHub Pages? Предыдущие версии сохранятся в истории GitHub.'))return;
    let before={},files={},originalPhones,newPhones;
    try{
      // Photos may intentionally be displayed without a title or caption.
      if(draft.services.some(x=>!x.title.trim()||!x.description.trim()))throw Error('У каждой услуги должны быть название и описание.');
      if(!draft.settings.heroLead.trim())throw Error('Укажите подзаголовок главной страницы.');
      originalPhones=existingPhones(docs['assets/map.js'].content);
      newPhones=draft.phones.map(matchPhone);
      if(!draft.manifest.categories.length)throw Error('Создайте хотя бы одну категорию.');
      if(draft.manifest.categories.some(c=>!c.name.trim()))throw Error('Заполните названия всех альбомов.');
      if(draft.manifest.items.some(item=>!draft.manifest.categories.some(c=>c.id===item.category)))throw Error('У фотографии выбран отсутствующий альбом.');
      files['index.html']=renderHomepage();
      files['projects.html']=renderPortfolio();
      files['services.html']=renderServicesPage();
      draft.manifest.note='Опубликовано '+draft.manifest.items.length+' фотографий работ и процессов студии EscoCarS.';
      draft.manifest.status='published';
      files['assets/works/manifest.json']=JSON.stringify(draft.manifest,null,2)+'\n';
      files['assets/admin-settings.json']=JSON.stringify(draft.settings,null,2)+'\n';
      for(const path of htmlPaths){
        const data=files[path]??docs[path].content;
        files[path]=replacePhones(data,originalPhones,newPhones);
      }
      files['assets/map.js']=replacePhones(docs['assets/map.js'].content,originalPhones,newPhones);
      // Only publish modified files and uploaded image blobs.
      for(const [path,content] of Object.entries(files))if(content!==docs[path].content)before[path]=content;
      if(!Object.keys(before).length&&!newImages.size){markDirty(false);return;}
      busy=true;$('publish').disabled=true;$('reload').disabled=true;
      notice('status','Загружаю фотографии и подготавливаю единый коммит…');
      const ref=await api('/git/ref/heads/'+MAIN);
      const oldCommit=ref.object.sha;
      const commit=await api('/git/commits/'+oldCommit);
      const entries=[];
      for(const [slug,obj] of newImages){
        if(!draft.manifest.items.some(item=>item.slug===slug))continue;
        const item=draft.manifest.items.find(x=>x.slug===slug);
        for(const [path,blob] of [[item.image,obj.large],[item.thumbnail,obj.small]]){
          const blobData=await api('/git/blobs','POST',{content:base64Of(await blob.arrayBuffer()),encoding:'base64'});
          entries.push({path,mode:'100644',type:'blob',sha:blobData.sha});
        }
      }
      for(const [path,content] of Object.entries(before)){
        const blob=await api('/git/blobs','POST',{content,encoding:'utf-8'});
        entries.push({path,mode:'100644',type:'blob',sha:blob.sha});
      }
      notice('status','Файлы загружены. Сохраняю изменения и обновляю сайт…');
      const tree=await api('/git/trees','POST',{base_tree:commit.tree.sha,tree:entries});
      const newCommit=await api('/git/commits','POST',{
        message:'Update EscoCarS content via admin panel',
        tree:tree.sha,parents:[oldCommit]
      });
      await api('/git/refs/heads/'+MAIN,'PATCH',{sha:newCommit.sha,force:false});
      notice('status','Изменения опубликованы в GitHub. GitHub Pages автоматически обновит сайт. Коммит: '+newCommit.sha.slice(0,10));
      await loadAfterPublish();
    }catch(e){notice('status',e.message,true);}
    finally{busy=false;$('publish').disabled=!dirty;$('reload').disabled=false;}
  }
  async function loadAfterPublish(){
    // Re-read from GitHub after successful commit; do not presume CDN propagation.
    const currentToken=token;
    clearPreviews();newImages.clear();
    token=currentToken;
    const fetched=await Promise.all(docPaths.map(fetchDocument));
    docs=Object.fromEntries(docPaths.map((p,i)=>[p,fetched[i]]));
    const manifest=normalizeManifest(JSON.parse(docs['assets/works/manifest.json'].content));
    draft={manifest,settings:JSON.parse(docs['assets/admin-settings.json'].content),
      services:readServices(docs['services.html'].content),
      phones:existingPhones(docs['assets/map.js'].content).map(x=>x.display)};
    originals=JSON.stringify(draft);markDirty(false);renderAll();
  }
  function logout(){
    token=null;docs={};draft=null;newImages.clear();clearPreviews();dirty=false;
    $('editor').hidden=true;$('connect').hidden=false;$('token').value='';
    notice('loginStatus','Отключено. Ключ доступа не сохранялся.');
  }
  $('login').addEventListener('click',()=>{
    if(!$('token').value.trim()){notice('loginStatus','Введите GitHub token.',true);return;}
    token=$('token').value.trim();$('token').value='';load();
  });
  $('token').addEventListener('keydown',e=>{if(e.key==='Enter')$('login').click();});
  $('reload').addEventListener('click',()=>{if(dirty&&!window.confirm('Отменить неопубликованные изменения?'))return;load();});
  $('logout').addEventListener('click',()=>{if(dirty&&!window.confirm('Есть неопубликованные изменения. Выйти без сохранения?'))return;logout();});
  document.querySelectorAll('[data-tab]').forEach(button=>button.addEventListener('click',()=>{
    document.querySelectorAll('[data-tab]').forEach(btn=>{const active=button===btn;btn.classList.toggle('active',active);btn.setAttribute('aria-selected',String(active));});
    document.querySelectorAll('.panel').forEach(panel=>panel.hidden=panel.id!==button.dataset.tab);
  }));
  $('addCategory').addEventListener('click',addCategory);
  $('categoryList').addEventListener('click',categoryAction);
  $('categoryList').addEventListener('change',categoryChange);
  $('photoList').addEventListener('input',e=>applyListChanges('photo',e));
  $('photoList').addEventListener('change',e=>applyListChanges('photo',e));
  $('photoList').addEventListener('click',e=>listAction('photo',e));
  $('serviceList').addEventListener('input',e=>applyListChanges('service',e));
  $('serviceList').addEventListener('click',e=>listAction('service',e));
  $('addService').addEventListener('click',()=>{
    if(draft.services.length>=40){notice('status','Максимум 40 услуг.',true);return;}
    draft.services.push({id:'',title:'Новая услуга',description:'Описание услуги.'});renderServices();markDirty();
  });
  $('files').addEventListener('change',e=>addPictures([...e.target.files]));
  $('heroSelect').addEventListener('change',e=>{draft.settings.heroImage=e.target.value;updateHeroPreview();markDirty();});
  $('heroLead').addEventListener('input',e=>{draft.settings.heroLead=e.target.value;markDirty();});
  ['phone1','phone2'].forEach((id,i)=>$(id).addEventListener('input',e=>{draft.phones[i]=e.target.value;markDirty();}));
  $('publish').addEventListener('click',publish);
  window.addEventListener('pagehide',()=>{token=null;});
})();