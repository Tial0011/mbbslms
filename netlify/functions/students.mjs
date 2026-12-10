import { db, requireIdentity, timestampDate } from './_shared/firebase.mjs';
import { endpoint, json } from './_shared/http.mjs';

async function handler(request) {
  await requireIdentity(request, ['lecturer']);
  const snapshot = await db.collection('users').where('role', '==', 'student').get();
  const students = snapshot.docs.map((doc) => {
    const student = doc.data();
    return {
      uid: doc.id,
      fullName: student.fullName || '',
      matricNumber: student.matricNumber || '',
      department: student.department || '',
      email: student.email || '',
      registeredAt: timestampDate(student.createdAt)?.toISOString() || null,
    };
  }).sort((a, b) => a.fullName.localeCompare(b.fullName));
  return json({ students });
}

export default endpoint(handler, ['GET']);
