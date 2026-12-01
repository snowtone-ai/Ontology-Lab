import { staffAvailability } from './roster.js';

export const transferredSession = 'Taken - different surgeon/specialty';
export const theatreTaskTypes = {
  cases:'症例追加', issue:'その他の課題', anaesthetist:'麻酔担当の手配', room:'手術室の変更', cancel:'セッションの取消',
};
export const theatreTaskAssignees = ['scheduler', 'clinician', 'manager'];

export function activeOffer(offer) {
  return ['offered', 'approved', 'applied'].includes(offer.status);
}

export function canOffer(state, session) {
  return Boolean(session && session.day > state.clock && session.day <= state.clock + 84 &&
    !state.bookings.some(booking => booking.session === session.id && ['booked', 'completed'].includes(booking.status)));
}

export function offerConsultants(state, session, offer) {
  if (!canOffer(state, session) || !state.raw.theatres.find(room => room.id === session.theatre)?.working) return [];
  const simultaneous = state.raw.sessions.filter(row => row.id !== session.id && row.day === session.day && row.slot === session.slot);
  const conflicts = new Set(simultaneous.map(row => row.rosterKey));
  for (const other of state.offers ?? []) {
    if (other.status === 'approved' && simultaneous.some(row => row.id === other.session)) conflicts.add(other.assignee.rosterKey);
  }
  return state.raw.staff.filter(member => member.rosterKey !== session.rosterKey && !conflicts.has(member.rosterKey) &&
    (offer.scope === 'any' || member.specialty === offer.specialty) && staffAvailability(member, session, state.raw.staffLeave).available);
}
