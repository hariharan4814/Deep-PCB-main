import {cropRegion} from './geometry.js';
const $ = selector => document.querySelector(selector);
let csrf = '', current = null, selected = null, reference = null, page = null;
const msg = (text, bad = false) => { $('#message').hidden = !text; $('#message').textContent = text; $('#message').className = `notice ${bad ? 'error' : ''}`; };
async function api(url, options = {}) {
  const response = await fetch(url, {credentials: 'include', ...options,
    headers: {'X-CSRFToken': csrf, ...options.headers}});
  const body = await response.json();
  if (!response.ok) { const error = new Error(body.error?.message || `HTTP ${response.status}`); error.body = body; throw error; }
  return body;
}
async function history(url = '/api/inspections/') {
  const body = await api(url); page = body.pagination;
  $('#history').replaceChildren();
  for (const item of body.data) {
    const b = document.createElement('button'); b.className = 'history-item';
    b.textContent = `#${item.id} · ${item.batch_id || 'No batch'} · ${item.status} · ${new Date(item.created_at).toLocaleString()}`;
    b.onclick = () => openInspection(item.id).catch(error => msg(error.message, true)); $('#history').append(b);
  }
  if (!body.data.length) $('#history').textContent = 'No inspections yet.';
  $('#previous').disabled = !page.previous; $('#next').disabled = !page.next;
}
async function openInspection(id) { const body = await api(`/api/inspections/${id}/`); await show(body.data); }
async function show(item) {
  current = item; selected = null; reference = null;
  $('#result').hidden = false; $('#detail').hidden = true;
  $('#inspection-title').textContent = `Inspection #${item.id}${item.batch_id ? ' · ' + item.batch_id : ''}`;
  $('#inspection-meta').textContent = `${item.detector_name} · ${item.status} · ${item.width} × ${item.height} pixels · ${new Date(item.created_at).toLocaleString()}`;
  $('#report-link').href = `/api/inspections/${item.id}/report/`;
  $('#overlay').replaceChildren(); $('#detections').replaceChildren();
  const image = $('#tested'); image.src = item.display_image_url; await image.decode();
  if (item.reference_display_image_url) { reference = new Image(); reference.src = item.reference_display_image_url; await reference.decode(); }
  $('#overlay').setAttribute('viewBox', `0 0 ${item.width} ${item.height}`);
  $('#empty-result').hidden = item.status !== 'completed' || item.detections.length > 0;
  if (item.error_message) msg(item.error_message, true);
  const select = $('#review-form select[name=corrected_class_id]'); select.replaceChildren();
  for (const [id, name] of Object.entries(item.model_info.classes || {})) {
    const option = document.createElement('option'); option.value = id; option.textContent = `${id}: ${name}`; select.append(option);
  }
  for (const d of item.detections) {
    const [x1, y1, x2, y2] = d.bbox_xyxy;
    const box = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    for (const [k, v] of Object.entries({x:x1,y:y1,width:x2-x1,height:y2-y1,tabindex:0,role:'button','aria-label':`Finding ${d.id}, ${d.class_name}`})) box.setAttribute(k,v);
    box.classList.add('box'); box.dataset.id = d.id; box.onclick = () => selectDetection(d.id);
    box.onkeydown = event => { if (['Enter',' '].includes(event.key)) { event.preventDefault(); selectDetection(d.id); } };
    $('#overlay').append(box);
    const row = document.createElement('tr'); row.dataset.id = d.id; row.tabIndex = 0;
    for (const value of [d.id, `${d.class_id}: ${d.class_name}`, `${(d.confidence*100).toFixed(2)}%`, d.bbox_xyxy.map(x=>x.toFixed(2)).join(', '),
      d.review_status + (d.latest_review?.corrected_class_name ? ` → ${d.latest_review.corrected_class_name}` : '')]) {
      const cell = document.createElement('td'); cell.textContent = value; row.append(cell);
    }
    row.onclick = () => selectDetection(d.id); row.onkeydown = event => { if(event.key==='Enter') selectDetection(d.id); }; $('#detections').append(row);
  }
}
function selectDetection(id) {
  selected = current.detections.find(d => d.id === id); $('#detail').hidden = false;
  document.querySelectorAll('[data-id]').forEach(el => el.classList.toggle('selected', Number(el.dataset.id) === id));
  $('#selected-title').textContent = `Finding #${id} · ${selected.class_name}`;
  const region = cropRegion(selected.bbox_xyxy, current.width, current.height);
  for (const [canvas, image] of [[$('#test-zoom'), $('#tested')], [$('#reference-zoom'), reference]]) {
    canvas.hidden = !image; if (!image) continue;
    canvas.width = region[2]; canvas.height = region[3];
    canvas.getContext('2d').drawImage(image, ...region, 0, 0, region[2], region[3]);
  }
  $('#no-reference').hidden = !!reference;
  $('#review-form').reset(); $('#review-form select[name=corrected_class_id]').disabled = true;
  $('#review-log').replaceChildren();
  for (const review of selected.reviews) {
    const p = document.createElement('p'); p.textContent = `${review.decision}${review.corrected_class_name ? ' → ' + review.corrected_class_name : ''} · ${review.reviewer_name} · ${new Date(review.created_at).toLocaleString()}${review.comment ? ' — ' + review.comment : ''}`; $('#review-log').append(p);
  }
}
$('#upload-form').onsubmit = async event => {
  event.preventDefault(); msg('Processing on CPU…'); const button = $('#inspect-button'); button.disabled = true;
  const form = new FormData(event.target); if (!form.get('reference_image')?.size) form.delete('reference_image');
  try { const body = await api('/api/inspections/', {method:'POST', body:form}); msg('Inspection saved. Select a finding to review.'); await show(body.data); }
  catch(error) { msg(error.body?.error?.details ? JSON.stringify(error.body.error.details) : error.message, true); if(error.body?.data?.id) await show(error.body.data); }
  finally { button.disabled = false; await history().catch(error => msg(error.message, true)); }
};
$('#review-form select[name=decision]').onchange = event => { $('#review-form select[name=corrected_class_id]').disabled = event.target.value !== 'corrected'; };
$('#review-form').onsubmit = async event => {
  event.preventDefault(); if (!selected) return;
  const data = Object.fromEntries(new FormData(event.target)); if(data.decision==='corrected') data.corrected_class_id = Number(data.corrected_class_id);
  const button = event.target.querySelector('button'); button.disabled = true;
  try { const id = selected.id; await api(`/api/detections/${id}/reviews/`, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data)}); await openInspection(current.id); selectDetection(id); msg('Review saved. Original model prediction is unchanged.'); }
  catch(error) { msg(error.message, true); } finally { button.disabled = false; }
};
$('#filter-form').onsubmit = event => {
  event.preventDefault();
  const query = new URLSearchParams(new FormData(event.target));
  if (!query.get('batch_id')) query.delete('batch_id');
  history(`/api/inspections/?${query}`).catch(error=>msg(error.message,true));
};
$('#previous').onclick = () => history(page.previous).catch(error=>msg(error.message,true));
$('#next').onclick = () => history(page.next).catch(error=>msg(error.message,true));
async function checkHealth() {
  const selected = $('#detector').value;
  $('#health').textContent = 'Loading selected PCB detector on CPU…';
  const health = (await api(`/api/health/?detector=${selected}`)).data.detector;
  if ($('#detector').value !== selected) return;
  const settings = health.model?.settings || {};
  $('#health').textContent = health.available ? `${selected} ready · CPU · confidence ${settings.conf} · IoU ${settings.iou} · image size ${settings.imgsz}` : health.message;
  $('#health').className = `notice ${health.available ? 'ready' : ''}`;
}
$('#detector').onchange = () => checkHealth().catch(error => msg(error.message, true));
try {
  const session = (await api('/api/session/')).data; csrf = session.csrf_token;
  if(session.authenticated) await history();
  await checkHealth();
} catch(error) { $('#health').textContent = 'Backend health check failed.'; msg(error.message,true); }
