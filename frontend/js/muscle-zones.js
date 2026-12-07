/**
 * Short zone info for the muscle sheet: what the zone does and a few guide moves.
 * Moves are free-exercise-db ids already in the guide; the first one is the zone's picture.
 */
import { ALL_EXERCISES, curatedLibraryId, exerciseImages } from './muscle-map.js?v=392';

export const MUSCLE_ZONES = {
  'delt-front': {
    job: 'ยกแขนไปข้างหน้า · ช่วยท่าดันอกและดันเหนือศีรษะ',
    moves: ['Dumbbell_Shoulder_Press', 'Front_Dumbbell_Raise', 'Upright_Barbell_Row'],
  },
  'delt-side': {
    aka: 'ไหล่กลาง',
    job: 'กางแขนออกด้านข้าง · ทำให้ไหล่ดูกว้าง',
    moves: ['Standing_Barbell_Press_Behind_Neck', 'Upright_Barbell_Row', 'Side_Lateral_Raise'],
  },
  'delt-rear': {
    job: 'ดึงแขนไปด้านหลัง · ช่วยท่าดึงและทรงไหล่',
    moves: ['Reverse_Machine_Flyes', 'Reverse_Flyes', 'Band_Pull_Apart'],
  },
  'delt-scap': {
    job: 'ไหล่หลังกับบีบสะบัก หมุนแขนออก · ช่วยท่าทางและข้อไหล่',
    moves: ['Face_Pull', 'Cable_Rope_Rear-Delt_Rows', 'Band_Pull_Apart'],
  },
  'traps-upper': {
    aka: 'ทราพีเซียสบน',
    job: 'ยักไหล่ ยกสะบักขึ้น · ช่วยท่าไฮพูลและดันเหนือศีรษะ',
    moves: ['Upright_Barbell_Row', 'Dumbbell_Shrug', 'Barbell_Shrug'],
  },
};

const EX_BY_ID = new Map(ALL_EXERCISES.map((e) => [e.id, e]));

/** Guide move for a free-exercise-db id: the curated move that uses its photo, else the photo move. */
export function zoneExercise(dbId) {
  return EX_BY_ID.get(curatedLibraryId(`db-${dbId}`)) || null;
}

/** @returns {null | { aka: string, job: string, moves: object[], img: string }} */
export function zoneInfo(regionId) {
  const z = MUSCLE_ZONES[regionId];
  if (!z) return null;
  const moves = z.moves.map(zoneExercise).filter(Boolean);
  return { aka: z.aka || '', job: z.job, moves, img: exerciseImages(moves[0])[0] || '' };
}
