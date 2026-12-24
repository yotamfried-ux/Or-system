import "server-only";

export function medicalStorageReady() {
  const env=process.env;
  const bucket=env.GCS_MEDICAL_BUCKET;
  return !!bucket && /^[a-z0-9-]{3,63}$/.test(bucket) &&
    ![env.GCS_PROGRESS_BUCKET,env.GCS_TECHNIQUE_BUCKET,env.GCS_SITE_BUCKET,env.GCS_PROFESSIONAL_BUCKET].includes(bucket);
}
