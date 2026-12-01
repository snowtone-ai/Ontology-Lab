import { dateAt } from './data.js';

export function sessionWindow(session) {
  const date = dateAt(session.day);
  const startMinute = session.slot === 'PM' ? 13 * 60 : 8 * 60;
  const time = minute => date + 'T' + String(Math.floor(minute / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0');
  return { start:time(startMinute), end:time(startMinute + session.minutes) };
}

export function staffAvailability(member, session, leaveRows) {
  if (!member || !leaveRows?.length) return { available:Boolean(member?.available) };
  const { start, end } = sessionWindow(session);
  const leave = leaveRows?.find(row => row.care_professional_id === member.id && row.leave_state === 'confirmed' &&
    row.leave_start_time < end && row.leave_end_time > start);
  return { available:Boolean(member.available && !leave), leave };
}

export function reservedAnaesthetists(session, sessions) {
  return new Set(sessions.filter(row => row.id !== session.id && row.day === session.day && row.slot === session.slot)
    .flatMap(row => row.anaesthetist_ids ?? []));
}
