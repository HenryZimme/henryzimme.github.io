// Observing-plan helpers for astcadence.html Figure 5 (no DOM).

/** clock times "HH:MM" for exposures at timesHr hours after startHHMM, to the nearest minute, wrapping at midnight. */
export function clockTimes(startHHMM, timesHr) {
  const [h, m] = startHHMM.split(':').map(Number), start = h * 60 + m;
  return timesHr.map(t => {
    const min = ((start + Math.round(t * 60)) % 1440 + 1440) % 1440;
    return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
  });
}

/** CSV text from rows of fields; fields with a comma, quote or newline are quoted. */
export function toCSV(rows) {
  const field = v => { const s = String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return rows.map(r => r.map(field).join(',')).join('\n') + '\n';
}
