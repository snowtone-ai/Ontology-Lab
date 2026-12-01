export const specialties = ['Orthopaedics', 'General Surgery', 'Urology', 'ENT', 'Gynaecology', 'Ophthalmology'];
export const bookingRequestReasons = ['臨床優先度', '長期待機', '延期後の再調整', 'その他'];
export const initialDesign = {
  identity: 'crosswalk', dedupe: true, freshness: 24, lateThreshold: 18,
  ranking: 'priority', allowSchedulerReview: false, automation: true,
  patientLabel: 'Patient', pathwayLabel: 'RTT Pathway', linkReadiness: true,
};
export const dayZero = '2026-03-31';
export const demoAnaesthetists = () => Array.from({ length:4 }, (_, index) => ({
  id:'AN-' + (index + 1), role:'Anaesthetist', available:true,
}));

export function dateAt(day) {
  return new Date(Date.parse(dayZero) + day * 86_400_000).toISOString().slice(0, 10);
}

function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

export function cohort(seed = 642, size = 4200) {
  const rng = random(seed);
  const ids = Array.from({ length: Math.floor(size * .85) }, (_, i) => 'P-' + String(i + 1).padStart(5, '0'));
  const patients = ids.map((id, i) => ({ id, mrn: 'MRN-' + (700000 + i), preopId: 'POA-' + (44000 + i) }));
  const staff = specialties.flatMap((specialty, i) => Array.from({ length: 5 }, (_, j) => ({
    id: 'ST-' + (i * 5 + j + 1), rosterKey: 'R-' + (810 + i * 5 + j), specialty, available: true,
  })));
  const anaesthetists = demoAnaesthetists();
  const theatres = Array.from({ length: 6 }, (_, i) => ({
    id: 'TH-' + (i + 1), site: i < 4 ? 'Riverside' : 'North Annex',
    equipment: i % 2 ? ['standard', 'scope'] : ['standard', 'implant'], working: true,
  }));
  const beds = theatres.map((theatre, i) => ({ id: 'B-' + (i + 1), site: theatre.site, capacity: 3 + i % 3 }));
  const epr = [];
  const preop = [];
  for (let i = 0; i < size; i++) {
    const patient = patients[i % patients.length];
    const id = 'RTT-' + String(i + 1).padStart(5, '0');
    const specialty = specialties[i % specialties.length];
    const q = rng();
    const days = Math.floor(q < .5 ? 1 + q * 158 : q < .653 ? 79 + (q - .5) * 307 :
      q < .92 ? 126 + (q - .653) * 530 : q < .987 ? 268 + (q - .92) * 1418 : 365 + (q - .987) * 10600);
    const priority = rng() < .08 ? 'P2' : rng() < .28 ? 'P3' : 'P4';
    const overnight = rng() < (i % 6 === 0 ? .53 : .18);
    const source = {
      row: id, id, patient: i % 113 === 5 ? 'MR?-' + i : patient.mrn, specialty: i % 89 === 7 ? specialty.toLowerCase() + ' ' : specialty,
      consultant: staff[(i % 6) * 5 + Math.floor(rng() * 5)].id, referred: i % 97 === 13 ? null : dateAt(-days),
      procedure: ['Joint procedure', 'Hernia repair', 'Endoscopic procedure', 'ENT procedure', 'Day procedure', 'Cataract procedure'][i % 6],
      priority, minutes: 30 + Math.floor(rng() * (overnight ? 9 : 6)) * 15, overnight,
      equipment: i % 11 === 0 ? 'implant' : i % 7 === 0 ? 'scope' : 'standard',
      status: i % 67 === 4 ? 'deferred' : 'waiting', updated: -((i % 19) * 5),
      possibleCompleted: i % 101 === 0, choiceAfter: i % 67 === 4 ? 24 : 0,
    };
    epr.push(source);
    if (i % 109 === 6) epr.push({ ...source, row: id + '-OLD', priority: 'P4', updated: source.updated - 60 });
    if (i % 59 !== 9) preop.push({
      row: 'CHECK-' + (i + 1), pathway: id, patient: i % 139 === 10 ? 'BAD-' + i : patient.preopId,
      ready: i % 13 !== 2 && i % 13 !== 8, updated: i % 97 === 14 ? -32 * 60 : -(i % 11) * 6,
    });
  }
  const sessions = Array.from({ length: 312 }, (_, i) => {
    const theatre = theatres[i % theatres.length];
    const specialty = specialties[(i + Math.floor(i / 6)) % specialties.length];
    const member = staff[specialties.indexOf(specialty) * 5 + Math.floor(i / 6) % 5];
    return { id: 'L-' + String(i + 1).padStart(3, '0'), day: 2 + Math.floor(i / 6) + Math.floor(i / 30) * 2,
      slot: i % 2 ? 'PM' : 'AM', theatre: theatre.id, bedGroup: beds[i % beds.length].id,
      specialty, rosterKey: member.rosterKey, minutes: i % 5 ? 240 : 210,
      anaesthetist_required:i % 6 < 5, anaesthetist_ids:i % 6 < 5 ? [anaesthetists[Math.floor(i % 6 / 2)].id] : [] };
  });
  return { patients, epr, preop, staff, staffLeave:[], anaesthetists, theatres, beds, sessions };
}

export function initialState(seed, size) {
  return {
    seed, size, clock: 0, design: { ...initialDesign }, raw: cohort(seed, size), feed: null,
    pending: [], bookings: [], requests: [], offers: [], theatreTasks: [], writeback: [], notes: {}, sets: {}, review: {}, scenarios: {},
    project: 'Elective Care Coordination', folders: {}, preferences: { workflow: 'Shared queue' }, reminders: [],
    objectTypes: [], linkTypes: [], actionTypes: [], interfaces: [], workshopModules: [],
  };
}

export const sources = {
  epr: { name: 'EPR · Inpatient PTL', owner: 'Elective access team', cadence: '15分（Lab）', key: 'row / id / MRN', },
  patients: { name: 'Patient identity crosswalk', owner: 'Information quality', cadence: '日次（Lab）', key: 'id / mrn / preopId' },
  preop: { name: 'Pre-op assessment', owner: 'POA nursing', cadence: '30分（Lab）', key: 'row / pathway / POA ID' },
  staff: { name: 'Staff roster', owner: 'Theatre workforce', cadence: '15分（Lab）', key: 'id / rosterKey' },
  staffLeave: { name: 'Staff absence diary', owner: 'Theatre workforce', cadence: '変更時（Lab）', key: 'id / care_professional_id' },
  anaesthetists: { name: 'Anaesthetist roster', owner: 'Theatre workforce', cadence: '変更時（Lab）', key: 'id' },
  theatres: { name: 'Theatre equipment', owner: 'Theatre operations', cadence: '変更時（Lab）', key: 'id' },
  beds: { name: 'Bed capacity', owner: 'Site operations', cadence: 'シフト時（Lab）', key: 'id' },
  sessions: { name: 'Theatre planning workbook', owner: 'Booking office', cadence: '日次（Lab）', key: 'id / rosterKey / theatre' },
};

export const roleLabels = {
  fde: 'FDE', ds: 'Deployment Strategist', scheduler: '予約担当', clinician: '臨床担当',
  quality: 'データ品質担当', manager: '運用管理者', observer: '監査・見学',
};
