import { Timestamp } from 'firebase-admin/firestore';
import { verifyLectureMedia } from './cloudinary.mjs';
import { COURSE_ID } from './domain.mjs';
import { HttpError, requireDate, requireString } from './http.mjs';
import { db, timestampDate } from './firebase.mjs';

export async function ensureCourse() {
  const ref = db.collection('courses').doc(COURSE_ID);
  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists) {
      transaction.create(ref, {
        courseId: COURSE_ID,
        title: 'Physiology',
        code: 'PHS',
        createdAt: Timestamp.now(),
      });
    }
  });
  return ref;
}

export async function validateLectureInput(input) {
  if (!input || typeof input !== 'object') {
    throw new HttpError(400, 'invalid_input', 'Lecture information is required.');
  }
  const title = requireString(input.title, 'Lecture title', 120);
  const topic = requireString(input.topic, 'Topic', 120);
  const description = requireString(input.description, 'Short description', 2000);
  const availableFrom = requireDate(input.availableFrom, 'Availability start');
  const availableUntil = requireDate(input.availableUntil, 'Availability closing time');
  if (availableUntil <= availableFrom) {
    throw new HttpError(400, 'invalid_input', 'The closing time must be after the start time.');
  }
  const threshold = Number(input.minEngagementPercent);
  if (!Number.isInteger(threshold) || threshold < 1 || threshold > 100) {
    throw new HttpError(400, 'invalid_input', 'Minimum engagement must be between 1% and 100%.');
  }

  const [audio, slides, video] = await Promise.all([
    verifyLectureMedia('audio', input.audio),
    verifyLectureMedia('slides', input.slides),
    input.video ? verifyLectureMedia('video', input.video) : Promise.resolve(null),
  ]);
  return {
    title,
    topic,
    description,
    availableFrom: Timestamp.fromDate(availableFrom),
    availableUntil: Timestamp.fromDate(availableUntil),
    minEngagementPercent: threshold,
    audio,
    slides,
    video,
  };
}

export function mediaAssets(lecture) {
  return ['audio', 'slides', 'video']
    .map((key) => lecture[key])
    .filter((asset) => asset && typeof asset.publicId === 'string');
}

export function serializeLecture(id, lecture, status) {
  return {
    id,
    courseId: lecture.courseId || COURSE_ID,
    title: lecture.title,
    topic: lecture.topic,
    description: lecture.description,
    status,
    availableFrom: timestampDate(lecture.availableFrom)?.toISOString() || null,
    availableUntil: timestampDate(lecture.availableUntil)?.toISOString() || null,
    minEngagementPercent: lecture.minEngagementPercent,
    audio: lecture.audio || null,
    slides: lecture.slides || null,
    video: lecture.video || null,
    createdAt: timestampDate(lecture.createdAt)?.toISOString() || null,
    updatedAt: timestampDate(lecture.updatedAt)?.toISOString() || null,
    publishedAt: timestampDate(lecture.publishedAt)?.toISOString() || null,
  };
}
