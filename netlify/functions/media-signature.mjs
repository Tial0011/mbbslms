import { createUploadSignature } from './_shared/cloudinary.mjs';
import { requireIdentity } from './_shared/firebase.mjs';
import { endpoint, HttpError, json, readJson } from './_shared/http.mjs';

async function handler(request) {
  await requireIdentity(request, ['lecturer']);
  const input = await readJson(request);
  if (!['audio', 'slides', 'video'].includes(input.kind)) {
    throw new HttpError(400, 'invalid_input', 'Choose audio, slides, or video.');
  }
  return json(createUploadSignature(input.kind));
}

export default endpoint(handler, ['POST']);
