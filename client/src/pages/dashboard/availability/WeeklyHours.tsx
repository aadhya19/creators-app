import { useState } from 'react';
import type { DayHours, TimeRange } from '../../../api/types';
import { ErrorText, Icon, useDismiss } from '../../../components/ui';
import { copyHours, dayProblem, displayTime, END_TIMES, nextRange, QUARTER_HOURS, sameRanges, WEEKDAY_NAMES } from '../../../lib/hours';

const DEFAULT_RANGE: TimeRange = { start: '10:00', end: '18:00' };

/** Weekly hours editor (Figma C5, C25, C26). Fully controlled. */
export function WeeklyHours({ week, onChange }: { week: DayHours[]; onChange: (week: DayHours[]) => void }) {
  const update = (weekday: number, fn: (d: DayHours) => DayHours) => onChange(week.map((d) => (d.weekday === weekday ? fn(d) : d)));

  return (
    <div>
      {week.map((day) => {
        const name = WEEKDAY_NAMES[day.weekday]!;
        const problem = day.enabled ? dayProblem(day.ranges) : null;
        const addable = nextRange(day.ranges);
        return (
          <div key={day.weekday} className="day-row">
            <label className="day-name">
              <input
                type="checkbox"
                aria-label={`Available on ${name}`}
                checked={day.enabled}
                onChange={(e) =>
                  update(day.weekday, (d) => ({ ...d, enabled: e.target.checked, ranges: e.target.checked && !d.ranges.length ? [{ ...DEFAULT_RANGE }] : d.ranges }))
                }
              />
              {name}
            </label>
            {day.enabled ? (
              <div className="ranges">
                {day.ranges.map((r, i) => (
                  <div key={i} className="range">
                    <TimeSelect
                      label={`${name} range ${i + 1} start`}
                      value={r.start}
                      options={QUARTER_HOURS}
                      invalid={Boolean(problem)}
                      onChange={(start) => update(day.weekday, (d) => ({ ...d, ranges: d.ranges.map((x, j) => (j === i ? { ...x, start } : x)) }))}
                    />
                    <span className="muted">–</span>
                    <TimeSelect
                      label={`${name} range ${i + 1} end`}
                      value={r.end}
                      options={END_TIMES}
                      invalid={Boolean(problem)}
                      onChange={(end) => update(day.weekday, (d) => ({ ...d, ranges: d.ranges.map((x, j) => (j === i ? { ...x, end } : x)) }))}
                    />
                    <button
                      className="btn btn-ghost btn-icon"
                      aria-label={`Remove ${name} ${displayTime(r.start)} to ${displayTime(r.end)}`}
                      onClick={() =>
                        update(day.weekday, (d) => {
                          const ranges = d.ranges.filter((_, j) => j !== i);
                          return { ...d, ranges, enabled: ranges.length > 0 };
                        })
                      }
                    >
                      <Icon name="x" />
                    </button>
                  </div>
                ))}
                {problem && <ErrorText>{problem}</ErrorText>}
              </div>
            ) : (
              <span className="unavailable-text">Unavailable</span>
            )}
            <div className="row gap-4" style={{ alignSelf: 'start' }}>
              <button
                className="btn btn-ghost btn-icon"
                aria-label={`Add hours on ${name}`}
                title="Add hours"
                disabled={day.enabled && (!addable || day.ranges.length >= 6)}
                onClick={() =>
                  update(day.weekday, (d) =>
                    d.enabled ? { ...d, ranges: [...d.ranges, nextRange(d.ranges)!] } : { ...d, enabled: true, ranges: d.ranges.length ? d.ranges : [{ ...DEFAULT_RANGE }] },
                  )
                }
              >
                <Icon name="plus" />
              </button>
              <CopyPopover week={week} from={day} onCopy={(targets) => onChange(copyHours(week, day.weekday, targets))} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function TimeSelect({ label, value, options, invalid, onChange }: { label: string; value: string; options: string[]; invalid: boolean; onChange: (v: string) => void }) {
  return (
    <select className={`time-select ${invalid ? 'has-error' : ''}`} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((t) => (
        <option key={t} value={t}>
          {displayTime(t)}
        </option>
      ))}
    </select>
  );
}

/** "Copy Monday's hours to" (Figma C26, C26b). Days that already match are disabled. */
function CopyPopover({ week, from, onCopy }: { week: DayHours[]; from: DayHours; onCopy: (weekdays: number[]) => void }) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<number[]>([]);
  const ref = useDismiss(open, () => setOpen(false));
  const name = WEEKDAY_NAMES[from.weekday]!;
  const canCopy = from.enabled && from.ranges.length > 0 && !dayProblem(from.ranges);
  const others = week.filter((d) => d.weekday !== from.weekday);
  const same = (d: DayHours) => d.enabled && sameRanges(d.ranges, from.ranges);

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        className="btn btn-ghost btn-icon"
        aria-label={`Copy ${name}’s hours to other days`}
        title="Copy to other days"
        aria-expanded={open}
        disabled={!canCopy}
        onClick={() => {
          setPicked([]);
          setOpen((o) => !o);
        }}
      >
        <Icon name="copy" />
      </button>
      {open && (
        <div className="popover" role="dialog" aria-label={`Copy ${name}’s hours`}>
          <strong className="small">Copy {name}’s hours to</strong>
          {others.map((d) => {
            const disabled = same(d);
            return (
              <label key={d.weekday} className="checkbox" style={{ justifyContent: 'space-between', opacity: disabled ? 0.55 : 1 }}>
                <span className="row gap-8">
                  <input
                    type="checkbox"
                    aria-label={`Copy to ${WEEKDAY_NAMES[d.weekday]}`}
                    disabled={disabled}
                    checked={disabled || picked.includes(d.weekday)}
                    onChange={(e) => setPicked((p) => (e.target.checked ? [...p, d.weekday] : p.filter((x) => x !== d.weekday)))}
                  />
                  {WEEKDAY_NAMES[d.weekday]}
                </span>
                {disabled && <span className="small muted">Same hours</span>}
              </label>
            );
          })}
          <button
            className="btn btn-primary btn-sm"
            disabled={!picked.length}
            onClick={() => {
              onCopy(picked);
              setOpen(false);
            }}
          >
            {picked.length ? `Copy to ${picked.length} ${picked.length === 1 ? 'day' : 'days'}` : 'Copy'}
          </button>
        </div>
      )}
    </div>
  );
}
