import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { db, requireIdentity } from './_shared/firebase.mjs';
import { deleteLectureMedia } from './_shared/cloudinary.mjs';
import { COURSE_ID, countNotStartedStudents, effectiveStatus } from './_shared/domain.mjs';
import { endpoint, HttpError, json, readJson, requireId } from './_shared/http.mjs';
import { ensureCourse, mediaAssets, serializeLecture, validateLectureInput } from './_shared/lectures.mjs';

async function lectureCounts(lectureId, registeredStudentIds) {
  const [progress, attendance] = await Promise.all([
    db.collection('lectures').doc(lectureId).collection('progress').get(),
    db.collection('lectures').doc(lectureId).collection('attendance').get(),
  ]);
  const registeredProgress = progress.docs.filter((doc) => registeredStudentIds.has(doc.id));
  const startedStudentIds = new Set(registeredProgress.map((doc) => doc.id));
  return {
    startedCount: registeredProgress.length,
    thresholdCount: registeredProgress.filter((doc) => Boolean(doc.data().thresholdMetAt)).length,
    notStartedCount: countNotStartedStudents(registeredStudentIds, startedStudentIds),
    attendanceCount: attendance.size,
  };
}

async function handler(request) {
  const identity = await requireIdentity(request, ['lecturer']);
  const now = Date.now();

  if (request.method === 'GET') {
    await ensureCourse();
    const lectureId = new URL(request.url).searchParams.get('lectureId');
    if (lectureId) {
      requireId(lectureId, 'Lecture ID');
      const [snapshot, studentsSnapshot] = await Promise.all([
        db.collection('lectures').doc(lectureId).get(),
        db.collection('users').where('role', '==', 'student').get(),
      ]);
      if (!snapshot.exists || snapshot.data().courseId !== COURSE_ID) {
        throw new HttpError(404, 'not_found', 'Lecture not found.');
      }
      const lecture = snapshot.data();
      const registeredStudentIds = new Set(studentsSnapshot.docs.map((doc) => doc.id));
      return json({ lecture: { ...serializeLecture(snapshot.id, lecture, effectiveStatus(lecture, now)), ...await lectureCounts(snapshot.id, registeredStudentIds) } });
    }

    const [snapshot, studentsSnapshot] = await Promise.all([
      db.collection('lectures').where('courseId', '==', COURSE_ID).get(),
      db.collection('users').where('role', '==', 'student').get(),
    ]);
    const registeredStudentIds = new Set(studentsSnapshot.docs.map((doc) => doc.id));
    const lectures = await Promise.all(snapshot.docs.map(async (doc) => {
      const lecture = doc.data();
      return {
        ...serializeLecture(doc.id, lecture, effectiveStatus(lecture, now)),
        ...await lectureCounts(doc.id, registeredStudentIds),
      };
    }));
    lectures.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    return json({ lectures });
  }

  if (request.method === 'POST') {
    const input = await readJson(request);
    if (input.action !== 'create') throw new HttpError(400, 'invalid_action', 'Unsupported lecture action.');
    const lecture = await validateLectureInput(input.lecture);
    await ensureCourse();
    const ref = db.collection('lectures').doc();
    const nowTime = Timestamp.now();
    await ref.create({
      ...lecture,
      courseId: COURSE_ID,
      status: 'draft',
      publishedAt: null,
      createdAt: nowTime,
      updatedAt: nowTime,
      createdBy: identity.uid,
    });
    return json({ lecture: serializeLecture(ref.id, { ...lecture, courseId: COURSE_ID, status: 'draft', createdAt: nowTime, updatedAt: nowTime }, 'draft') }, 201);
  }

  if (request.method === 'PATCH') {
    const input = await readJson(request);
    const lectureId = requireId(input.lectureId, 'Lecture ID');
    const ref = db.collection('lectures').doc(lectureId);
    const snapshot = await ref.get();
    if (!snapshot.exists || snapshot.data().courseId !== COURSE_ID) {
      throw new HttpError(404, 'not_found', 'Lecture not found.');
    }
    const current = snapshot.data();
    let cleanupWarning = false;

    if (input.action === 'publish') {
      const nowDate = new Date();
      if (current.availableUntil.toDate() <= nowDate) {
        throw new HttpError(400, 'invalid_availability', 'The closing time has passed. Update availability before publishing.');
      }
      await ref.update({
        status: effectiveStatus({ ...current, publishedAt: Timestamp.fromDate(nowDate) }, nowDate.getTime()),
        publishedAt: Timestamp.fromDate(nowDate),
        updatedAt: FieldValue.serverTimestamp(),
      });
    } else if (input.action === 'unpublish') {
      await ref.update({
        status: 'draft',
        publishedAt: null,
        updatedAt: FieldValue.serverTimestamp(),
      });
    } else if (input.action === 'update') {
      const validated = await validateLectureInput(input.lecture);
      const updated = {
        ...current,
        ...validated,
        publishedAt: current.publishedAt,
      };
      await ref.update({
        ...validated,
        status: effectiveStatus(updated, Date.now()),
        updatedAt: FieldValue.serverTimestamp(),
      });
      const currentIds = new Set(mediaAssets(validated).map((asset) => asset.publicId));
      const replacedAssets = mediaAssets(current).filter((asset) => !currentIds.has(asset.publicId));
      if (replacedAssets.length) {
        try {
          await deleteLectureMedia(replacedAssets);
        } catch (error) {
          cleanupWarning = true;
          console.error('Lecture was updated but replaced Cloudinary assets need cleanup:', error);
        }
      }
    } else {
      throw new HttpError(400, 'invalid_action', 'Unsupported lecture action.');
    }

    const latest = (await ref.get()).data();
    return json({
      lecture: serializeLecture(lectureId, latest, effectiveStatus(latest)),
      ...(cleanupWarning ? { cleanupWarning: true } : {}),
    });
  }

  const input = await readJson(request);
  const lectureId = requireId(input.lectureId, 'Lecture ID');
  const ref = db.collection('lectures').doc(lectureId);
  const snapshot = await ref.get();
  if (!snapshot.exists || snapshot.data().courseId !== COURSE_ID) {
    throw new HttpError(404, 'not_found', 'Lecture not found.');
  }
  await deleteLectureMedia(mediaAssets(snapshot.data()));
  await db.recursiveDelete(ref);
  return json({ deleted: true });
}

export const handlerFunction = endpoint(handler, ['GET', 'POST', 'PATCH', 'DELETE']);
export default handlerFunction;
