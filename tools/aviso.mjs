// Aviso diario: si hoy aún no hay foto, manda una notificación a los móviles que lo han activado.
// Lo ejecuta GitHub cada hora. Necesita dos secretos del repositorio: FIREBASE_SA y ALBUM.
import crypto from 'node:crypto';

const sa = JSON.parse(process.env.FIREBASE_SA || '{}'), ALBUM = (process.env.ALBUM || '').trim();
if (!sa.client_email || !sa.private_key || !ALBUM) { console.log('Faltan los secretos FIREBASE_SA o ALBUM: no se hace nada.'); process.exit(0); }
const PROJECT = sa.project_id, DRY = process.env.DRY === '1', FORCE = process.env.FORCE === '1';
const b64 = x => Buffer.from(x).toString('base64url');

async function accessToken() {
  const now = Math.floor(Date.now() / 1000);
  const head = b64(JSON.stringify({alg: 'RS256', typ: 'JWT'}));
  const body = b64(JSON.stringify({iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging https://www.googleapis.com/auth/datastore', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 600}));
  const sig = crypto.createSign('RSA-SHA256').update(head + '.' + body).sign(sa.private_key).toString('base64url');
  const r = await fetch('https://oauth2.googleapis.com/token', {method: 'POST', headers: {'content-type': 'application/x-www-form-urlencoded'}, body: new URLSearchParams({grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${body}.${sig}`})});
  const j = await r.json(); if (!j.access_token) throw new Error('No se pudo obtener el acceso (' + r.status + ')');
  return j.access_token;
}

const madrid = new Intl.DateTimeFormat('en-CA', {timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23'}).formatToParts(new Date());
const part = t => madrid.find(p => p.type === t).value;
const today = `${part('year')}-${part('month')}-${part('day')}`, hour = Number(part('hour'));
const dayNum = Math.round((Date.parse(today) - Date.parse('2026-12-02')) / 864e5) + 1;

const tok = await accessToken(), H = {authorization: 'Bearer ' + tok, 'content-type': 'application/json'};
const base = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/albums/${ALBUM}`;

const q = await (await fetch(base + ':runQuery', {method: 'POST', headers: H, body: JSON.stringify({structuredQuery: {from: [{collectionId: 'photos'}], where: {fieldFilter: {field: {fieldPath: 'day'}, op: 'EQUAL', value: {stringValue: today}}}, limit: 1}})})).json();
const hasPhoto = Array.isArray(q) && q.some(x => x.document);
const list = await (await fetch(base + '/push?pageSize=100', {headers: H})).json();
const docs = list.documents || [];
console.log(`Hoy ${today} (día ${dayNum}), ${hour} h en Madrid. Foto de hoy: ${hasPhoto ? 'sí' : 'no'}. Móviles con aviso: ${docs.length}.`);

let sent = 0;
for (const d of docs) {
  const f = d.fields || {}, token = f.token?.stringValue, h = Number(f.hour?.integerValue ?? f.hour?.doubleValue ?? 20), last = f.last?.stringValue || '';
  if (!token) continue;
  const due = FORCE || (!hasPhoto && last !== today && hour >= h && hour - h <= 3);
  if (!due) continue;
  if (DRY) { console.log('  (prueba) se avisaría a un móvil'); continue; }
  const r = await fetch(`https://fcm.googleapis.com/v1/projects/${PROJECT}/messages:send`, {method: 'POST', headers: H, body: JSON.stringify({message: {token, data: {title: '📸 ¿Ya está la foto de hoy?', body: `Día ${dayNum} de Gustavo. Toca para añadirla.`, url: './'}, webpush: {headers: {Urgency: 'high', TTL: '14400'}}}})});
  if (r.ok) { sent++; await fetch(`https://firestore.googleapis.com/v1/${d.name}?updateMask.fieldPaths=last`, {method: 'PATCH', headers: H, body: JSON.stringify({fields: {last: {stringValue: today}}})}); }
  else if (r.status === 404 || r.status === 400) { await fetch(`https://firestore.googleapis.com/v1/${d.name}`, {method: 'DELETE', headers: H}); console.log('  un móvil ya no admite avisos: se quita de la lista'); }
  else console.log('  no se pudo avisar a un móvil (' + r.status + ')');
}
console.log(`Avisos enviados: ${sent}.`);
