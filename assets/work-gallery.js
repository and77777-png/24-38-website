/* EscoCarS – albums by work category. Reads the same manifest as the GitHub admin. */
(() => {
  'use strict';
  const grid=document.getElementById('works-grid');
  if(!grid)return;
  const canUseImage=path=>/^assets\/works\/[a-zA-Z0-9._-]+\.webp$/.test(String(path||''));
  const one=(tag,className,text)=>{
    const el=document.createElement(tag);
    if(className)el.className=className;
    if(text!==undefined)el.textContent=text;
    return el;
  };
  let albums=[],current=null,photoIndex=0,opener=null;
  const collection=one('div','works-collection');
  collection.hidden=true;collection.setAttribute('role','dialog');collection.setAttribute('aria-modal','true');collection.setAttribute('aria-label','Фотографии направления работ');
  const panel=one('div','works-collection-panel');
  const header=one('div','works-collection-header'),heading=one('div','');
  const title=one('h2',''),count=one('p','works-collection-count');
  const closeAlbum=one('button','works-collection-close','Закрыть ×');
  closeAlbum.type='button';closeAlbum.setAttribute('aria-label','Закрыть галерею');
  heading.append(title,count);header.append(heading,closeAlbum);
  const photos=one('div','works-collection-grid');panel.append(header,photos);collection.append(panel);
  const lightbox=one('div','works-lightbox');lightbox.hidden=true;
  lightbox.setAttribute('role','dialog');lightbox.setAttribute('aria-modal','true');lightbox.setAttribute('aria-label','Просмотр фотографии');
  const closePhoto=one('button','works-close','×');closePhoto.type='button';closePhoto.setAttribute('aria-label','Назад к фотографиям');
  const figure=one('figure','works-lightbox-figure'),picture=one('img',''),caption=one('figcaption','');
  figure.append(picture,caption);
  const previous=one('button','works-photo-nav works-photo-prev','‹'),next=one('button','works-photo-nav works-photo-next','›');
  previous.type=next.type='button';previous.setAttribute('aria-label','Предыдущее фото');next.setAttribute('aria-label','Следующее фото');
  lightbox.append(closePhoto,previous,figure,next);
  document.body.append(collection,lightbox);
  const keepScroll=()=>{document.body.style.overflow=(collection.hidden&&lightbox.hidden)?'':'hidden';};
  function closeLightbox(){
    lightbox.hidden=true;picture.removeAttribute('src');keepScroll();
    if(!collection.hidden)closeAlbum.focus();
  }
  function closeCollection(){
    closeLightbox();collection.hidden=true;current=null;photos.replaceChildren();keepScroll();
    opener?.focus();opener=null;
  }
  function showPhoto(i){
    if(!current||!current.items.length)return;
    photoIndex=(i+current.items.length)%current.items.length;
    const item=current.items[photoIndex];
    picture.src=item.image;
    picture.alt=item.title||current.category.name;
    caption.textContent=[item.title,item.description].filter(Boolean).join(' — ')||current.category.name;
    previous.hidden=next.hidden=current.items.length<2;
    lightbox.hidden=false;keepScroll();closePhoto.focus();
  }
  function openCollection(group,focusSlug){
    if(!group)return;
    if(!collection.hidden)closeCollection();
    current=group;opener=document.activeElement;
    title.textContent=group.category.name;
    count.textContent=group.items.length+' '+(group.items.length===1?'фотография':group.items.length<5?'фотографии':'фотографий');
    photos.replaceChildren();
    group.items.forEach((item,i)=>{
      const card=one('button','works-collection-photo');
      card.type='button';card.setAttribute('aria-label','Открыть фото: '+(item.title||group.category.name));
      const img=one('img');img.src=item.thumbnail||item.image;img.alt=item.title||group.category.name;img.loading='lazy';img.decoding='async';
      const name=one('span','',item.title||group.category.name);
      card.append(img,name);card.addEventListener('click',()=>showPhoto(i));photos.append(card);
    });
    collection.hidden=false;keepScroll();closeAlbum.focus();
    if(focusSlug){const i=group.items.findIndex(x=>x.slug===focusSlug);if(i>=0)showPhoto(i);}
  }
  closeAlbum.addEventListener('click',closeCollection);
  closePhoto.addEventListener('click',closeLightbox);
  previous.addEventListener('click',()=>showPhoto(photoIndex-1));
  next.addEventListener('click',()=>showPhoto(photoIndex+1));
  collection.addEventListener('click',e=>{if(e.target===collection)closeCollection();});
  lightbox.addEventListener('click',e=>{if(e.target===lightbox)closeLightbox();});
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'){if(!lightbox.hidden)closeLightbox();else if(!collection.hidden)closeCollection();}
    else if(!lightbox.hidden&&e.key==='ArrowRight')showPhoto(photoIndex+1);
    else if(!lightbox.hidden&&e.key==='ArrowLeft')showPhoto(photoIndex-1);
  });
  let touchStart=0;
  picture.addEventListener('touchstart',e=>{touchStart=e.changedTouches[0]?.screenX||0;},{passive:true});
  picture.addEventListener('touchend',e=>{
    const delta=(e.changedTouches[0]?.screenX||0)-touchStart;
    if(!lightbox.hidden&&Math.abs(delta)>60)showPhoto(photoIndex+(delta<0?1:-1));
  },{passive:true});
  function buildAlbums(manifest){
    const valid=manifest.items.filter(item=>canUseImage(item.image)&&canUseImage(item.thumbnail));
    const defined=Array.isArray(manifest.categories)?manifest.categories:[];
    const categories=[...defined];
    for(const item of valid)if(!categories.some(cat=>cat.id===item.category))
      categories.push({id:item.category,name:item.categoryLabel||item.category,coverSlug:''});
    albums=categories.map(category=>({
      category,items:valid.filter(item=>item.category===category.id)
    })).filter(group=>group.items.length>0);
    if(!albums.length)throw Error('В галерее нет фотографий');
    grid.replaceChildren();
    albums.forEach(group=>{
      const cover=group.items.find(item=>item.slug===group.category.coverSlug)||group.items[0];
      const article=one('article','works-card works-album');
      article.id='album-'+group.category.id;article.dataset.workCategory=group.category.id;
      const button=one('button','works-image-button works-album-open');
      button.type='button';button.setAttribute('aria-label','Открыть альбом «'+group.category.name+'»');
      const img=one('img');img.src=cover.image;img.alt='Обложка: '+group.category.name;img.loading='lazy';img.decoding='async';
      if(canUseImage(cover.thumbnail))img.srcset=cover.thumbnail+' 380w, '+cover.image+' 900w';
      img.sizes='(max-width: 620px) calc(100vw - 34px), (max-width: 900px) 48vw, 31vw';
      const badge=one('span','works-album-count',String(group.items.length)+' фото');
      const symbol=one('span','works-zoom','↗');symbol.setAttribute('aria-hidden','true');
      button.append(img,badge,symbol);
      const info=one('div','works-card-info'),label=one('h3','',group.category.name);
      const hint=one('p','','');
      hint.textContent='Смотреть фотографии';
      info.append(label,hint);article.append(button,info);
      button.addEventListener('click',()=>openCollection(group));
      grid.append(article);
    });
    const note=document.querySelector('.works-small-note');
    if(note)note.textContent='Категории работ EscoCarS · '+valid.length+' реальных фотографий в '+albums.length+' альбомах.';
    const hash=decodeURIComponent(location.hash.slice(1));
    if(hash.startsWith('album-')){
      const id=hash.slice(6),group=albums.find(g=>g.category.id===id);
      if(group)openCollection(group);
    }else if(hash.startsWith('work-')){
      const item=valid.find(x=>{
        const match=String(x.slug).match(/-(\d{4})$/);
        const id=match?'work-new-'+match[1]:Number.isInteger(x.sourcePhoto)?'work-'+x.sourcePhoto:'work-'+x.slug.replace(/[^a-z0-9-]/gi,'');
        return id===hash;
      });
      if(item)openCollection(albums.find(g=>g.category.id===item.category),item.slug);
    }
  }
  // Progressive enhancement: old photo cards remain if the manifest cannot be retrieved.
  fetch('assets/works/manifest.json',{cache:'no-store'})
    .then(resp=>{if(!resp.ok)throw Error('Manifest '+resp.status);return resp.json();})
    .then(buildAlbums)
    .catch(()=>{
      grid.querySelectorAll('[data-work-open]').forEach(button=>button.addEventListener('click',()=>{
        const card=button.closest('.works-card'),img=button.querySelector('img');
        const item={image:img?.getAttribute('src'),title:card?.querySelector('h3')?.textContent||'Фото',description:''};
        if(item.image)openCollection({category:{name:item.title},items:[item]});
      }));
    });
})();