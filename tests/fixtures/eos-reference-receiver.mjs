// Copied verbatim from Engineering-OS templates/analytics-platform/product-intelligence/reference-receiver.mjs
// at 90debef7d79b044298e4ba5d7a091de1d397b698 (EOS PR 328, same owner). Test fixture only — not deployable.
// Synthetic, in-memory reference for the EOS aggregate-report protocol. Not a deployable service.
import { createHmac, createHash, timingSafeEqual } from 'node:crypto';
const code = /^[a-z0-9-]{1,48}$/;
const metrics = new Set('eligible_visits eligible_signups eligible_first_value eligible_paid_conversions signup_conversion activation_conversion paid_conversion task_success task_abandonment task_error first_click_success task_duration_bucket_rate interaction_bucket_rate return_7d return_30d feature_adoption support_resolution_bucket_rate web_vital_good_rate generic_error_rate campaign_conversion renewal_rate churn_rate refund_rate feedback_positive_rate'.split(' '));
const release = /^[a-z0-9.-]{1,32}$/;
const noncePattern = /^[a-zA-Z0-9_-]{16,128}$/;
const exact = (v, keys) => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v,k));
const integer = (n,min) => Number.isSafeInteger(n) && n >= min && n <= 1000000000;
const date = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s;
const mac = (key,installation,timestamp,nonce,body) => createHmac('sha256',key).update(`${installation}\n${timestamp}\n${nonce}\n`).update(body).digest('hex');
export function signReport({body,installation,key,timestamp,nonce}) {
  return {'x-eos-installation':installation,'x-eos-timestamp':String(timestamp),'x-eos-nonce':nonce,'x-eos-signature':mac(key,installation,timestamp,nonce,body)};
}
function validReport(r, installation, p) {
  const k=p.k;
  if (!integer(k,20) || !exact(r,['schema_version','installation_code','window_start','window_end','release_group','rows']) || r.schema_version!==1 || r.installation_code!==installation || !date(r.window_start) || !date(r.window_end) || r.window_start>=r.window_end || !p.windows.includes(`${r.window_start}/${r.window_end}`) || typeof r.release_group!=='string' || !release.test(r.release_group) || r.release_group!==p.releaseGroup || !Array.isArray(r.rows) || r.rows.length<1 || r.rows.length>24) return false;
  const seen=new Set();
  for (const row of r.rows) {
    if (!exact(row,['metric_id','eligible_distinct','numerator','denominator']) || typeof row.metric_id!=='string' || !metrics.has(row.metric_id) || !p.metrics.includes(row.metric_id) || seen.has(row.metric_id) || !integer(row.eligible_distinct,k) || !integer(row.numerator,k) || !integer(row.denominator,2*k) || row.denominator-row.numerator<k) return false;
    seen.add(row.metric_id);
  }
  return true;
}
const outcome = (status,code) => ({status,code});
export function createReceiver({installations,clock=()=>Math.floor(Date.now()/1000)}) {
  // Synchronous memory state for deterministic tests only. Production must use an atomic durable store.
  const accepted=new Map(), nonces=new Map();
  return ({body,headers}) => {
    if (typeof body!=='string' || Buffer.byteLength(body,'utf8')>65536) return outcome(413,'body_limit');
    const installation=headers?.['x-eos-installation'], timestamp=headers?.['x-eos-timestamp'], nonce=headers?.['x-eos-nonce'], signature=headers?.['x-eos-signature'];
    const p=typeof installation==='string'&&code.test(installation)?installations.get(installation):null;
    if (!p?.enabled || !Buffer.isBuffer(p.key) || p.key.length<32) return outcome(403,'not_enabled');
    if (typeof timestamp!=='string'||!/^\d{10}$/.test(timestamp)||Math.abs(clock()-Number(timestamp))>300||typeof nonce!=='string'||!noncePattern.test(nonce)||typeof signature!=='string'||!/^[a-f0-9]{64}$/.test(signature)) return outcome(401,'invalid_auth');
    const expected=mac(p.key,installation,timestamp,nonce,body);
    if (!timingSafeEqual(Buffer.from(signature,'hex'),Buffer.from(expected,'hex'))) return outcome(401,'invalid_auth');
    let r; try {r=JSON.parse(body);} catch {return outcome(422,'invalid_report');}
    if (!Array.isArray(p.windows)||!Array.isArray(p.metrics)||!validReport(r,installation,p)) return outcome(422,'invalid_report');
    const digest=createHash('sha256').update(body).digest('hex');
    const nk=`${installation}/${nonce}`, rk=`${installation}/${r.window_start}/${r.window_end}`;
    const priorNonce=nonces.get(nk), prior=accepted.get(rk);
    if (priorNonce && (priorNonce.digest!==digest || priorNonce.reportKey!==rk)) return outcome(409,'conflict');
    if (prior) {
      if (prior.digest!==digest) return outcome(409,'conflict');
      nonces.set(nk,{digest,reportKey:rk});
      return outcome(200,'duplicate');
    }
    for (const v of accepted.values()) if(v.installation===installation && r.window_start<v.end && v.start<r.window_end) return outcome(409,'overlapping_window');
    accepted.set(rk,{installation,start:r.window_start,end:r.window_end,digest});
    nonces.set(nk,{digest,reportKey:rk});
    return outcome(201,'accepted');
  };
}
