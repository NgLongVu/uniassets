'use strict';
(() => {
  const MAX_BYTES=5*1024*1024;
  const accept='image/jpeg,image/png,image/webp';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const validUrl=url=>typeof url==='string' && /^\/api\/inventories\/[A-Za-z0-9_-]+\/items\/[A-Za-z0-9_-]+\/attachments\/[A-Za-z0-9_-]+\/content$/.test(url);
  const sizeLabel=size=>size>=1024*1024?(size/1024/1024).toFixed(1)+' MB':Math.ceil(size/1024)+' KB';
  let cameraStream=null,cameraOwner=null,cameraTarget=null;

  function gallery(files,history=false){
    return `<div class="attachment-gallery">${(files||[]).filter(file=>validUrl(file.url)).map(file=>`
      <figure class="attachment-card ${history?'attachment-archived':''}">
        <button type="button" class="attachment-thumb" data-photo-url="${esc(file.url)}" data-photo-name="${esc(file.originalName)}" aria-label="Xem ảnh ${esc(file.originalName)}">
          <img src="${esc(file.url+'?thumbnail=1')}" alt="${esc(file.originalName)}" loading="lazy">
        </button>
        <figcaption><span class="attachment-name">${esc(file.originalName)}</span><small>${sizeLabel(file.size)} · ${history?'Lịch sử minh chứng':'Đã lưu'}</small></figcaption>
      </figure>`).join('')}</div>`;
  }
  function markup(item,editable){
    return `<section class="attachment-panel" data-photo-item="${esc(item.id)}" aria-label="Ảnh minh chứng ${esc(item.asset)}">
      <div class="attachment-heading"><strong>Ảnh minh chứng</strong><span class="attachment-count"></span></div>
      ${editable?`<div class="attachment-controls">
        <button type="button" class="button secondary" data-photo-pick>Chọn ảnh</button>
        <button type="button" class="button secondary" data-photo-camera>Chụp ảnh</button>
        <input type="file" class="attachment-file-input" accept="${accept}" multiple data-photo-files aria-label="Chọn ảnh cho ${esc(item.asset)}">
        <input type="file" class="attachment-file-input" accept="${accept}" capture="environment" data-photo-capture aria-label="Chụp ảnh cho ${esc(item.asset)}">
      </div><p class="attachment-help">JPG, PNG, WEBP · tối đa 5 ảnh, 5 MB mỗi ảnh. Ảnh được lưu ngay khi tải xong; kết quả kiểm kê vẫn cần bấm Lưu kết quả.</p>`:''}
      <p class="attachment-error" role="alert"></p>
      <div class="attachment-current"></div>
      <div class="attachment-pending" aria-live="polite"></div>
      <details class="attachment-history"><summary>Ảnh đã gỡ (giữ để đối chiếu lịch sử)</summary><div class="attachment-history-gallery"></div></details>
    </section>`;
  }
  function showImage(url,name){
    if(!validUrl(url))return;
    const dialog=document.querySelector('#attachment-viewer'),image=dialog.querySelector('img');
    dialog.querySelector('.attachment-viewer-title').textContent=name;
    dialog.querySelector('.attachment-viewer-status').textContent='Đang tải ảnh…';
    image.onload=()=>{dialog.querySelector('.attachment-viewer-status').textContent='';};
    image.onerror=()=>{if(dialog.open)dialog.querySelector('.attachment-viewer-status').textContent='Không thể tải ảnh. Kiểm tra kết nối hoặc quyền xem minh chứng.';};
    image.src=url;dialog.showModal();
  }
  function closeCamera(){
    cameraStream?.getTracks().forEach(track=>track.stop());cameraStream=null;
    const dialog=document.querySelector('#attachment-camera');
    dialog.querySelector('video').srcObject=null;
    if(dialog.open)dialog.close();cameraOwner=null;cameraTarget=null;
  }
  async function openCamera(owner,item,panel){
    // Mobile browsers support the native capture input; desktop gets a live view.
    if(/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || !navigator.mediaDevices?.getUserMedia){
      panel.querySelector('[data-photo-capture]').click();return;
    }
    try {
      const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}}});
      if(owner.disposed){stream.getTracks().forEach(track=>track.stop());return;}
      closeCamera();cameraStream=stream;cameraOwner=owner;cameraTarget=item;
      const dialog=document.querySelector('#attachment-camera'),video=dialog.querySelector('video');
      const shot=dialog.querySelector('[data-camera-shot]');shot.disabled=true;
      video.onloadedmetadata=()=>{shot.disabled=false;};video.srcObject=stream;
      dialog.showModal();await video.play();
    } catch {
      closeCamera();panel.querySelector('.attachment-error').textContent='Không mở được camera hoặc chưa được cấp quyền. Bạn vẫn có thể dùng nút Chọn ảnh.';
    }
  }
  function mount(root,inventory,editable,request){
    const pending=new Map(),deleting=new Set(),running=new Set();
    const owner={disposed:false,hasPending:()=>[...pending.values()].some(entries=>entries.some(entry=>['queued','uploading'].includes(entry.state))) || deleting.size>0,
      hasErrors:()=>[...pending.values()].some(entries=>entries.some(entry=>entry.state==='error'))};
    const panelFor=item=>root.querySelector(`[data-photo-item="${CSS.escape(item.id)}"]`);
    const entriesFor=item=>pending.get(item.id)||[];
    function reflectBusy(){
      const submit=document.querySelector('#modal-submit');
      submit.disabled=owner.hasPending();
    }
    function draw(item){
      if(owner.disposed)return;
      const panel=panelFor(item);
      panel.querySelector('.attachment-count').textContent=`${item.attachments.length}/5 ảnh đã lưu`;
      panel.querySelector('.attachment-current').innerHTML=item.attachments.length?gallery(item.attachments):'<p class="attachment-empty">Chưa có ảnh minh chứng.</p>';
      if(editable){
        const cards=panel.querySelectorAll('.attachment-current .attachment-card');
        item.attachments.forEach((file,index)=>{
          const button=document.createElement('button');button.type='button';button.className='attachment-remove';
          button.dataset.photoRemove=file.id;button.textContent=deleting.has(file.id)?'Đang gỡ…':'Gỡ ảnh';button.disabled=deleting.has(file.id);
          button.setAttribute('aria-label',`Gỡ ảnh ${file.originalName}`);cards[index]?.append(button);
        });
      }
      panel.querySelector('.attachment-pending').innerHTML=entriesFor(item).map(entry=>`
        <div class="attachment-queue ${entry.state==='error'?'has-error':''}">
          ${entry.preview?`<img src="${esc(entry.preview)}" alt="Ảnh xem trước ${esc(entry.file.name)}">`:''}
          <div><span class="attachment-name">${esc(entry.file.name)}</span><small>${esc(entry.message)}</small></div>
          ${entry.state==='error'?`<button type="button" data-photo-discard="${entry.id}">Bỏ ảnh lỗi</button>`:''}
        </div>`).join('');
      const historical=item.removedAttachments || [];
      panel.querySelector('.attachment-history').hidden=!historical.length;
      panel.querySelector('.attachment-history-gallery').innerHTML=gallery(historical,true);
      const atLimit=item.attachments.length+entriesFor(item).filter(entry=>['queued','uploading'].includes(entry.state)).length>=5;
      panel.querySelectorAll('[data-photo-pick],[data-photo-camera]').forEach(button=>button.disabled=atLimit);
      reflectBusy();
    }
    function fileError(file){
      if(!/\.(jpe?g|png|webp)$/i.test(file.name) || (file.type && !accept.split(',').includes(file.type)))return 'Chỉ chọn ảnh JPG, PNG hoặc WEBP.';
      if(file.size>MAX_BYTES)return 'Mỗi ảnh tối đa 5 MB.';
      if(!file.size)return 'Không thể tải tệp ảnh rỗng.';
      return '';
    }
    async function drain(item){
      if(running.has(item.id))return;running.add(item.id);
      try {
        let entry;
        while(!owner.disposed && (entry=entriesFor(item).find(x=>x.state==='queued'))){
          entry.state='uploading';entry.message='Đang tải ảnh…';draw(item);
          try {
            const result=await request(`/api/inventories/${inventory.id}/items/${item.id}/attachments`,{
              method:'POST',body:entry.file,signal:AbortSignal.any([owner.abort.signal,AbortSignal.timeout(60000)]),
              headers:{'Content-Type':entry.file.type||'application/octet-stream','X-File-Name':encodeURIComponent(entry.file.name)}
            });
            if(owner.disposed)return;
            if(!result?.id || result.itemId!==item.id || !validUrl(result.url))throw Error('Máy chủ chưa xác nhận lưu ảnh. Hãy mở lại phiếu để kiểm tra.');
            item.attachments.push(result);
            pending.set(item.id,entriesFor(item).filter(x=>x!==entry));
            URL.revokeObjectURL(entry.preview);
          } catch(error){
            if(owner.disposed)return;
            entry.state='error';entry.message=error.message || 'Tải ảnh thất bại. Hãy chọn lại ảnh để thử lại.';
          }
          draw(item);
        }
      } finally {running.delete(item.id);if(!owner.disposed)reflectBusy();}
    }
    function addFiles(item,files){
      if(owner.disposed || !editable)return;
      const panel=panelFor(item);panel.querySelector('.attachment-error').textContent='';
      const selected=[...files],reserved=entriesFor(item).filter(x=>['queued','uploading'].includes(x.state)).length;
      if(item.attachments.length+reserved+selected.length>5){panel.querySelector('.attachment-error').textContent='Mỗi thiết bị tối đa 5 ảnh. Hãy chọn ít ảnh hơn hoặc gỡ ảnh đã lưu.';return;}
      for(const file of selected){
        const error=fileError(file);
        if(error){panel.querySelector('.attachment-error').textContent=`${file.name}: ${error}`;continue;}
        const entries=entriesFor(item);
        entries.push({id:crypto.randomUUID(),file,preview:URL.createObjectURL(file),state:'queued',message:'Đang chờ tải…'});
        pending.set(item.id,entries);
      }
      draw(item);drain(item);
    }
    owner.addFiles=addFiles;owner.abort=new AbortController();
    const click=async event=>{
      const view=event.target.closest('[data-photo-url]');
      if(view){showImage(view.dataset.photoUrl,view.dataset.photoName);return;}
      const panel=event.target.closest('[data-photo-item]');if(!panel || !editable)return;
      const item=inventory.items.find(x=>x.id===panel.dataset.photoItem);if(!item)return;
      if(event.target.closest('[data-photo-pick]'))panel.querySelector('[data-photo-files]').click();
      if(event.target.closest('[data-photo-camera]'))openCamera(owner,item,panel);
      const discard=event.target.closest('[data-photo-discard]');
      if(discard){const entry=entriesFor(item).find(x=>x.id===discard.dataset.photoDiscard);if(entry){URL.revokeObjectURL(entry.preview);pending.set(item.id,entriesFor(item).filter(x=>x!==entry));draw(item);}}
      const remove=event.target.closest('[data-photo-remove]');
      if(remove && !remove.disabled){
        const file=item.attachments.find(x=>x.id===remove.dataset.photoRemove);if(!file)return;
        deleting.add(file.id);draw(item);panel.querySelector('.attachment-error').textContent='';
        try {
          const result=await request(`/api/inventories/${inventory.id}/items/${item.id}/attachments/${file.id}`,{method:'DELETE'});
          if(owner.disposed)return;
          if(result?.id!==file.id || !result.removedAt)throw Error('Máy chủ chưa xác nhận gỡ ảnh. Hãy mở lại phiếu để kiểm tra.');
          item.attachments=item.attachments.filter(x=>x.id!==file.id);item.removedAttachments.push(result);
        } catch(error){if(!owner.disposed)panel.querySelector('.attachment-error').textContent=error.message || 'Không thể gỡ ảnh. Hãy thử lại.';}
        finally {deleting.delete(file.id);draw(item);}
      }
    };
    const change=event=>{
      if(!event.target.matches('[data-photo-files],[data-photo-capture]'))return;
      const panel=event.target.closest('[data-photo-item]');
      const item=inventory.items.find(x=>x.id===panel.dataset.photoItem);
      addFiles(item,event.target.files);event.target.value='';
    };
    const imageError=event=>{
      if(event.target.matches('.attachment-thumb img')){
        event.target.alt='Không thể tải ảnh. Bấm xem ảnh để thử lại.';
        const card=event.target.closest('.attachment-card');card.classList.add('has-error');
        card.querySelector('small').textContent='Không thể tải ảnh. Bấm ảnh để thử lại.';
      }
    };
    inventory.items.forEach(item=>{item.attachments ||= [];item.removedAttachments ||= [];draw(item);});
    root.addEventListener('click',click);root.addEventListener('change',change);root.addEventListener('error',imageError,true);
    owner.dispose=()=>{
      owner.disposed=true;owner.abort.abort('dialog-closed');
      root.removeEventListener('click',click);root.removeEventListener('change',change);root.removeEventListener('error',imageError,true);
      pending.forEach(entries=>entries.forEach(entry=>URL.revokeObjectURL(entry.preview)));
      if(cameraOwner===owner)closeCamera();
      document.querySelector('#modal-submit').disabled=false;
    };
    document.querySelector('#form-dialog').addEventListener('close',owner.dispose,{once:true});
    return owner;
  }
  document.addEventListener('click',event=>{
    if(event.target.closest('[data-photo-viewer-close]'))document.querySelector('#attachment-viewer').close();
    if(event.target.closest('[data-camera-close]'))closeCamera();
    if(event.target.closest('[data-camera-shot]') && cameraOwner){
      const owner=cameraOwner,item=cameraTarget,video=document.querySelector('#attachment-camera video');
      if(!video.videoWidth)return;
      event.target.closest('[data-camera-shot]').disabled=true;
      const canvas=document.createElement('canvas');canvas.width=video.videoWidth;canvas.height=video.videoHeight;
      canvas.getContext('2d').drawImage(video,0,0);
      canvas.toBlob(blob=>{closeCamera();if(blob && !owner.disposed)owner.addFiles(item,[new File([blob],`minh-chung-${item.asset}-${Date.now()}.jpg`,{type:'image/jpeg'})]);},'image/jpeg',.92);
    }
  });
  document.querySelector('#attachment-viewer').addEventListener('close',()=>document.querySelector('#attachment-viewer img').removeAttribute('src'));
  document.querySelector('#attachment-camera').addEventListener('close',closeCamera);
  window.InventoryAttachments={markup,gallery,mount};
})();
